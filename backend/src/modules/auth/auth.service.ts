import { env, isProd } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { hmacSha256, randomCode, randomDigits, safeEqual } from '../../lib/crypto';
import { AppError, badRequest } from '../../lib/errors';
import { otpProvider } from '../../lib/otp-provider';
import { issueTokens } from '../../lib/tokens';

const OTP_TTL_MS = 5 * 60_000;
const RESEND_COOLDOWN_MS = 30_000;
const MAX_OTP_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;

const hashOtp = (phone: string, code: string) => hmacSha256(env.OTP_SECRET, `${phone}:${code}`);

export async function sendOtp(phone: string) {
  const since = new Date(Date.now() - 3600_000);
  const recent = await prisma.otpRequest.findMany({
    where: { phone, createdAt: { gte: since } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  if (recent.length >= MAX_OTP_PER_HOUR) {
    throw new AppError(429, 'OTP_LIMIT', 'Too many OTP requests. Please try again after some time.');
  }
  const last = recent[0];
  if (last && Date.now() - last.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    const wait = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - last.createdAt.getTime())) / 1000);
    throw new AppError(429, 'OTP_COOLDOWN', `Please wait ${wait}s before requesting a new OTP`);
  }

  const useFixed = !isProd && env.OTP_PROVIDER === 'console' && env.DEV_FIXED_OTP;
  const code = useFixed ? env.DEV_FIXED_OTP : randomDigits(6);

  const request = await prisma.otpRequest.create({
    data: { phone, codeHash: hashOtp(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
  });
  try {
    await otpProvider.send(phone, code);
  } catch (err) {
    // the SMS never left – don't count this attempt against the resend cooldown
    await prisma.otpRequest.delete({ where: { id: request.id } }).catch(() => undefined);
    throw err;
  }

  return { resendAfterSeconds: RESEND_COOLDOWN_MS / 1000, expiresInSeconds: OTP_TTL_MS / 1000 };
}

async function uniqueReferralCode() {
  for (let i = 0; i < 5; i++) {
    const code = `MM${randomCode(6)}`;
    const exists = await prisma.user.findUnique({ where: { referralCode: code }, select: { id: true } });
    if (!exists) return code;
  }
  throw new Error('Could not generate referral code');
}

export async function verifyOtp(input: { phone: string; code: string; referralCode?: string; name?: string }) {
  const { phone, code } = input;
  const otp = await prisma.otpRequest.findFirst({
    where: { phone, consumed: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!otp) throw badRequest('OTP expired. Please request a new one.', undefined, 'OTP_EXPIRED');
  if (otp.attempts >= MAX_ATTEMPTS) {
    throw badRequest('Too many wrong attempts. Please request a new OTP.', undefined, 'OTP_LOCKED');
  }
  if (!safeEqual(otp.codeHash, hashOtp(phone, code))) {
    await prisma.otpRequest.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    throw badRequest('Incorrect OTP', { attemptsLeft: MAX_ATTEMPTS - otp.attempts - 1 }, 'OTP_INVALID');
  }
  await prisma.otpRequest.update({ where: { id: otp.id }, data: { consumed: true } });

  let user = await prisma.user.findUnique({ where: { phone } });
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
