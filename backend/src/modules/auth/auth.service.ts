import { env, isProd, otpOnScreen, testLoginPhones } from '../../config/env';
import { prisma, type Tx } from '../../lib/prisma';
import { hmacSha256, randomCode, randomDigits, safeEqual } from '../../lib/crypto';
import { AppError, badRequest } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { otpProvider } from '../../lib/otp-provider';
import { issueTokens } from '../../lib/tokens';

const OTP_TTL_MS = 5 * 60_000;
const RESEND_COOLDOWN_MS = 30_000;
const MAX_OTP_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;
// MSG91 requests can take 10 seconds; allow operations queued behind a send to finish.
const OTP_TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 20_000 };

// A customer test code must stop working if the number becomes staff or leaves the test list.
// Likewise, a code issued in console mode cannot carry over to live SMS.
const hashOtp = (phone: string, code: string, testLogin: boolean) =>
  hmacSha256(env.OTP_SECRET, `${testLogin ? 'test' : env.OTP_PROVIDER}:${phone}:${code}`);

/** Login shortcuts are for customers only: a staff account can manage the shop, so it always gets a real OTP. */
async function isCustomerNumber(tx: Tx, phone: string) {
  const user = await tx.user.findUnique({ where: { phone }, select: { role: true } });
  return !user || user.role === 'CUSTOMER';
}

/**
 * TEST_LOGIN_PHONES log in with TEST_LOGIN_OTP and get no SMS. Customers only: a staff account can
 * manage the shop, so it always gets a real OTP even if its number is on the list.
 */
async function isTestLogin(tx: Tx, phone: string) {
  return testLoginPhones.has(phone) && isCustomerNumber(tx, phone);
}

/** Serializes OTP operations across API processes, including numbers without a user account yet. */
async function lockPhone(tx: Tx, phone: string) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('meat-marine:otp'), hashtext(${phone}))::text`;
}

export async function sendOtp(phone: string) {
  const testCode = await prisma.$transaction(async (tx) => {
    await lockPhone(tx, phone);
    const now = Date.now();
    const recent = await tx.otpRequest.findMany({
      where: { phone, createdAt: { gte: new Date(now - 3600_000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (recent.length >= MAX_OTP_PER_HOUR) {
      throw new AppError(429, 'OTP_LIMIT', 'Too many OTP requests. Please try again after some time.');
    }
    const last = recent[0];
    if (last && now - last.createdAt.getTime() < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - (now - last.createdAt.getTime())) / 1000);
      throw new AppError(429, 'OTP_COOLDOWN', `Please wait ${wait}s before requesting a new OTP`, { retryAfterSeconds: wait });
    }

    const testLogin = await isTestLogin(tx, phone);
    const useFixed = !isProd && env.OTP_PROVIDER === 'console' && env.DEV_FIXED_OTP;
    const code = testLogin ? env.TEST_LOGIN_OTP : useFixed ? env.DEV_FIXED_OTP : randomDigits(6);

    // A failed send rolls back both the new request and retirement of the previous code.
    await tx.otpRequest.updateMany({ where: { phone, consumed: false }, data: { consumed: true } });
    await tx.otpRequest.create({
      data: { phone, codeHash: hashOtp(phone, code, testLogin), expiresAt: new Date(now + OTP_TTL_MS) },
    });
    if (testLogin) {
      logger.info('Test login OTP requested; no SMS sent');
    } else {
      await otpProvider.send(phone, code);
    }
    // Testing aid (OTP_ON_SCREEN=yes, console OTP only): the app shows a customer's code on the login screen.
    // Staff numbers never get it: the admin website is public, so their code stays in the server log.
    return otpOnScreen && (testLogin || (await isCustomerNumber(tx, phone))) ? code : null;
  }, OTP_TRANSACTION_OPTIONS);

  return {
    resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
    expiresInSeconds: OTP_TTL_MS / 1000,
    ...(testCode ? { testCode } : {}),
  };
}

async function uniqueReferralCode() {
  for (let i = 0; i < 5; i++) {
    const code = `MM${randomCode(6)}`;
    const exists = await prisma.user.findUnique({ where: { referralCode: code }, select: { id: true } });
    if (!exists) return code;
  }
  throw new Error('Could not generate referral code');
}

export async function verifyOtp(input: {
  phone: string;
  code: string;
  referralCode?: string;
  name?: string;
  /** admin web panel: refuse numbers that are not shop staff, without creating an account */
  staffOnly?: boolean;
}) {
  const { phone, code } = input;
  const verification = await prisma.$transaction(async (tx) => {
    await lockPhone(tx, phone);
    // Never fall back to an earlier code once the latest request has expired or been used.
    const otp = await tx.otpRequest.findFirst({
      where: { phone },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.consumed || otp.expiresAt.getTime() <= Date.now()) {
      return badRequest('OTP expired. Please request a new one.', undefined, 'OTP_EXPIRED');
    }
    if (otp.attempts >= MAX_ATTEMPTS) {
      return badRequest('Too many wrong attempts. Please request a new OTP.', undefined, 'OTP_LOCKED');
    }
    const testLogin = await isTestLogin(tx, phone);
    if (!safeEqual(otp.codeHash, hashOtp(phone, code, testLogin))) {
      await tx.otpRequest.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      // Return the error so the failed-attempt increment commits before it is thrown.
      return badRequest('Incorrect OTP', { attemptsLeft: MAX_ATTEMPTS - otp.attempts - 1 }, 'OTP_INVALID');
    }
    await tx.otpRequest.update({ where: { id: otp.id }, data: { consumed: true } });
    return { testLogin };
  }, OTP_TRANSACTION_OPTIONS);
  if (verification instanceof AppError) throw verification;

  let user = await prisma.user.findUnique({ where: { phone } });
  if (verification.testLogin && user && user.role !== 'CUSTOMER') {
    throw badRequest('Please request a new OTP.', undefined, 'OTP_EXPIRED');
  }
  if (input.staffOnly && (!user || (user.role !== 'ADMIN' && user.role !== 'STORE_MANAGER'))) {
    throw new AppError(403, 'NOT_STAFF', 'This number does not have admin access.');
  }
  const isNewUser = !user;
  if (!user) {
    let referredById: string | undefined;
    if (input.referralCode) {
      const referrer = await prisma.user.findUnique({
        where: { referralCode: input.referralCode.trim().toUpperCase() },
        select: { id: true },
      });
      referredById = referrer?.id;
    }
    user = await prisma.user.create({
      data: { phone, name: input.name?.trim() || null, referralCode: await uniqueReferralCode(), referredById },
    });
  }
  if (user.isBlocked) throw new AppError(403, 'BLOCKED', 'Your account is blocked. Please contact support.');

  const tokens = await issueTokens(user);
  return { ...tokens, isNewUser, user: publicUser(user) };
}

export function publicUser(u: {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  role: string;
  referralCode: string;
  walletBalance: number;
}) {
  return {
    id: u.id,
    phone: u.phone,
    name: u.name,
    email: u.email,
    role: u.role,
    referralCode: u.referralCode,
    walletBalance: u.walletBalance,
  };
}
