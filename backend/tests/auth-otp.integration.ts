import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { PrismaClient, type Role } from '@prisma/client';
import { config } from 'dotenv';

// Only a fresh schema on a local database is touched. Override the local .env URL with:
// OTP_TEST_DATABASE_URL=postgresql://user:password@127.0.0.1:5432/postgres npm run test:otp:integration
config({ quiet: true });
const databaseUrl = process.env.OTP_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const schemaName = `otp_integration_${randomUUID().replaceAll('-', '')}`;
const testOtp = '483920';
const sms: { phone: string; code: string }[] = [];
const failedPhones = new Set<string>();
let providerDelayMs = 0;
let providerEntered: (() => void) | undefined;
let administration: PrismaClient | undefined;
let schemaCreated = false;
let prisma: typeof import('../src/lib/prisma').prisma;
let otpProvider: typeof import('../src/lib/otp-provider').otpProvider;
let originalSend: typeof otpProvider.send;
let sendOtp: typeof import('../src/modules/auth/auth.service').sendOtp;
let verifyOtp: typeof import('../src/modules/auth/auth.service').verifyOtp;
let AppError: typeof import('../src/lib/errors').AppError;

function errorCode(code: string) {
  return (err: unknown) => {
    assert.ok(err instanceof AppError);
    assert.equal(err.code, code);
    return true;
  };
}

function sentCode(phone: string) {
  const sent = sms.filter((entry) => entry.phone === phone).at(-1);
  assert.ok(sent, 'the fake provider must have received this phone');
  assert.match(sent.code, /^\d{6}$/);
  return sent.code;
}

function wrongCode(code: string) {
  return `${(Number(code[0]) + 1) % 10}${code.slice(1)}`;
}

async function allowResend(phone: string) {
  await prisma.otpRequest.updateMany({
    where: { phone },
    data: { createdAt: new Date(Date.now() - 31_000) },
  });
}

async function createUser(phone: string, role: Role = 'CUSTOMER', isBlocked = false) {
  return prisma.user.create({
    data: { phone, role, isBlocked, referralCode: `IT${randomUUID().replaceAll('-', '')}` },
  });
}

before(async () => {
  assert.ok(databaseUrl, 'Set OTP_TEST_DATABASE_URL to an available local PostgreSQL database');
  const url = new URL(databaseUrl);
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol), 'Integration tests require PostgreSQL');
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Integration tests refuse non-local database hosts');
  assert.equal(url.searchParams.has('host'), false, 'A database host override is not allowed in integration tests');
  assert.equal(url.searchParams.has('options'), false, 'Database options overrides are not allowed in integration tests');
  url.searchParams.set('schema', schemaName);
  url.searchParams.set('connection_limit', '12');

  // The application must never use production credentials, fixed development OTPs, or a real SMS provider.
  Object.assign(process.env, {
    DOTENV_CONFIG_PATH: '/tmp/meat-marine-otp-integration-no-env',
    NODE_ENV: 'test',
    DATABASE_URL: url.toString(),
    JWT_ACCESS_SECRET: 'integration-access-secret',
    JWT_REFRESH_SECRET: 'integration-refresh-secret',
    OTP_SECRET: 'integration-otp-secret',
    OTP_PROVIDER: 'console',
    DEV_FIXED_OTP: '',
    MSG91_AUTH_KEY: '',
    MSG91_TEMPLATE_ID: '',
    TEST_LOGIN_PHONES: '9990000001,9990000002,9990000003,9990000004,9990000005',
    TEST_LOGIN_OTP: testOtp,
    RAZORPAY_KEY_ID: '',
    RAZORPAY_KEY_SECRET: '',
    RAZORPAY_WEBHOOK_SECRET: '',
  });

  administration = new PrismaClient({ datasourceUrl: url.toString() });
  await administration.$executeRawUnsafe(`CREATE SCHEMA "${schemaName}"`);
  schemaCreated = true;
  const currentSchema = await administration.$queryRaw<{ name: string }[]>`SELECT current_schema() AS name`;
  assert.equal(currentSchema[0]?.name, schemaName, 'Migrations must target only the new isolated schema');
  const migration = readFileSync(join(process.cwd(), 'prisma/migrations/20261211055115_init/migration.sql'), 'utf8');
  for (const statement of migration.split(';').filter((part) => part.trim())) {
    await administration.$executeRawUnsafe(statement);
  }

  ({ prisma } = await import('../src/lib/prisma'));
  ({ otpProvider } = await import('../src/lib/otp-provider'));
  ({ sendOtp, verifyOtp } = await import('../src/modules/auth/auth.service'));
  ({ AppError } = await import('../src/lib/errors'));
  const { logger } = await import('../src/lib/logger');
  logger.level = 'silent';
  originalSend = otpProvider.send;
  otpProvider.send = async (phone, code) => {
    sms.push({ phone, code });
    providerEntered?.();
    if (providerDelayMs) await new Promise((resolve) => setTimeout(resolve, providerDelayMs));
    if (failedPhones.has(phone)) throw new AppError(502, 'OTP_SEND_FAILED', 'Fake provider failure');
  };
}, { timeout: 30_000 });

beforeEach(() => {
  failedPhones.clear();
  providerDelayMs = 0;
  providerEntered = undefined;
});

after(async () => {
  if (otpProvider && originalSend) otpProvider.send = originalSend;
  if (prisma) await prisma.$disconnect();
  try {
    if (administration && schemaCreated) {
      // schemaName is generated above; no user-supplied schema or existing data is deleted.
      await administration.$executeRawUnsafe(`DROP SCHEMA "${schemaName}" CASCADE`);
    }
  } finally {
    await administration?.$disconnect();
  }
});

test('HTTP OTP login validates requests, exposes cooldown details, rotates refresh tokens and logs out', async () => {
  const { createApp } = await import('../src/app');
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    const phone = '9881000020';
    type HttpError = { error: { code: string; details?: { retryAfterSeconds?: number } } };
    type Session = { accessToken: string; refreshToken: string; user: { id: string; phone: string; role: string }; isNewUser: boolean };
    async function post<T>(path: string, body: Record<string, unknown>) {
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: response.status, data: await response.json() as T };
    }

    const sent = await post<{ resendAfterSeconds: number; expiresInSeconds: number }>('/auth/otp/send', { phone: '+91 98810 00020' });
    assert.equal(sent.status, 200);
    assert.deepEqual(sent.data, { resendAfterSeconds: 30, expiresInSeconds: 300 });
    const code = sentCode(phone);
    const cooldown = await post<HttpError>('/auth/otp/send', { phone });
    assert.equal(cooldown.status, 429);
    assert.equal(cooldown.data.error.code, 'OTP_COOLDOWN');
    const retryAfterSeconds = cooldown.data.error.details?.retryAfterSeconds;
    assert.ok(typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0 && retryAfterSeconds <= 30);
    assert.equal(sms.filter((entry) => entry.phone === phone).length, 1);

    const shortCode = await post<HttpError>('/auth/otp/verify', { phone, code: '1234' });
    assert.equal(shortCode.status, 400);
    assert.equal(shortCode.data.error.code, 'VALIDATION_ERROR');
    assert.equal((await prisma.otpRequest.findFirstOrThrow({ where: { phone } })).attempts, 0);

    const verified = await post<Session>('/auth/otp/verify', { phone, code });
    assert.equal(verified.status, 200);
    assert.equal(verified.data.isNewUser, true);
    assert.equal(verified.data.user.phone, phone);
    assert.equal(verified.data.user.role, 'CUSTOMER');
    assert.ok(verified.data.accessToken);
    assert.ok(verified.data.refreshToken);
    const profile = await fetch(`${base}/users/me`, { headers: { Authorization: `Bearer ${verified.data.accessToken}` } });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json() as { user: { id: string } }).user.id, verified.data.user.id);
    const reusedCode = await post<HttpError>('/auth/otp/verify', { phone, code });
    assert.equal(reusedCode.status, 400);
    assert.equal(reusedCode.data.error.code, 'OTP_EXPIRED');

    const refreshed = await post<Session>('/auth/refresh', { refreshToken: verified.data.refreshToken });
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.data.user.id, verified.data.user.id);
    assert.ok(refreshed.data.accessToken);
    assert.notEqual(refreshed.data.refreshToken, verified.data.refreshToken);
    const reusedRefresh = await post<HttpError>('/auth/refresh', { refreshToken: verified.data.refreshToken });
    assert.equal(reusedRefresh.status, 401);
    assert.equal(reusedRefresh.data.error.code, 'UNAUTHORIZED');
    const logout = await post<{ ok: boolean }>('/auth/logout', { refreshToken: refreshed.data.refreshToken });
    assert.equal(logout.status, 200);
    assert.deepEqual(logout.data, { ok: true });
    const loggedOutRefresh = await post<HttpError>('/auth/refresh', { refreshToken: refreshed.data.refreshToken });
    assert.equal(loggedOutRefresh.status, 401);
    assert.equal(loggedOutRefresh.data.error.code, 'UNAUTHORIZED');
    assert.equal((await post('/auth/logout', { refreshToken: refreshed.data.refreshToken })).status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
});

test('send and verify create a customer session and enforce the resend cooldown', async () => {
  const phone = '9881000001';
  const result = await sendOtp(phone);
  assert.deepEqual(result, { resendAfterSeconds: 30, expiresInSeconds: 300 });
  const code = sentCode(phone);
  const request = await prisma.otpRequest.findFirstOrThrow({ where: { phone } });
  assert.notEqual(request.codeHash, code, 'plaintext OTPs must not be stored');
  assert.ok(request.expiresAt.getTime() > Date.now() + 290_000);
  await assert.rejects(sendOtp(phone), (err: unknown) => {
    assert.ok(err instanceof AppError);
    assert.equal(err.code, 'OTP_COOLDOWN');
    assert.equal(err.status, 429);
    const details = err.details as { retryAfterSeconds: number };
    assert.ok(details.retryAfterSeconds > 0 && details.retryAfterSeconds <= 30);
    return true;
  });
  assert.equal(sms.filter((entry) => entry.phone === phone).length, 1);
  const session = await verifyOtp({ phone, code, name: '  Test Customer  ' });
  assert.equal(session.isNewUser, true);
  assert.equal(session.user.phone, phone);
  assert.equal(session.user.name, 'Test Customer');
  assert.equal(session.user.role, 'CUSTOMER');
  assert.ok(session.accessToken);
  assert.ok(session.refreshToken);
  assert.equal(await prisma.refreshToken.count({ where: { userId: session.user.id } }), 1);
});

test('resend retires the old code and it never returns after the latest code is consumed', async () => {
  const phone = '9881000002';
  await sendOtp(phone);
  const firstCode = sentCode(phone);
  let latestCode = firstCode;
  // A random replacement can legitimately match the first code, so avoid a probabilistic failure.
  for (let attempt = 0; attempt < 3 && latestCode === firstCode; attempt++) {
    await allowResend(phone);
    await sendOtp(phone);
    latestCode = sentCode(phone);
  }
  assert.notEqual(latestCode, firstCode);
  await assert.rejects(verifyOtp({ phone, code: firstCode }), errorCode('OTP_INVALID'));
  const session = await verifyOtp({ phone, code: latestCode });
  assert.equal(session.user.phone, phone);
  await assert.rejects(verifyOtp({ phone, code: firstCode }), errorCode('OTP_EXPIRED'));
  await assert.rejects(verifyOtp({ phone, code: latestCode }), errorCode('OTP_EXPIRED'));
  assert.equal(await prisma.otpRequest.count({ where: { phone, consumed: false } }), 0);
});

test('parallel sends produce exactly one provider call and one OTP request', async () => {
  const phone = '9881000003';
  providerDelayMs = 40;
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => sendOtp(phone)));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const rejected = results.filter((result) => result.status === 'rejected');
  assert.equal(rejected.length, 7);
  for (const result of rejected) errorCode('OTP_COOLDOWN')(result.reason);
  assert.equal(sms.filter((entry) => entry.phone === phone).length, 1);
  assert.equal(await prisma.otpRequest.count({ where: { phone } }), 1);
});

test('parallel verification consumes a code exactly once and creates one session', async () => {
  const phone = '9881000004';
  await sendOtp(phone);
  const code = sentCode(phone);
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => verifyOtp({ phone, code })));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const rejected = results.filter((result) => result.status === 'rejected');
  assert.equal(rejected.length, 7);
  for (const result of rejected) errorCode('OTP_EXPIRED')(result.reason);
  const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
  assert.equal(await prisma.refreshToken.count({ where: { userId: user.id } }), 1);
});

test('verification waits safely behind a send that takes longer than the default transaction timeout', { timeout: 15_000 }, async () => {
  const phone = '9881000013';
  providerDelayMs = 5_500;
  const entered = new Promise<void>((resolve) => { providerEntered = resolve; });
  const sending = sendOtp(phone);
  await entered;
  const [, session] = await Promise.all([sending, verifyOtp({ phone, code: sentCode(phone) })]);
  assert.equal(session.user.phone, phone);
  assert.equal(await prisma.refreshToken.count({ where: { userId: session.user.id } }), 1);
});

test('parallel wrong guesses commit no more than five attempts and then lock even the correct code', async () => {
  const phone = '9881000005';
  await sendOtp(phone);
  const code = sentCode(phone);
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => verifyOtp({ phone, code: wrongCode(code) })));
  const errors = results.map((result) => {
    assert.ok(result.status === 'rejected');
    assert.ok(result.reason instanceof AppError);
    return result.reason as InstanceType<typeof AppError>;
  });
  const invalid = errors.filter((error) => error.code === 'OTP_INVALID');
  assert.equal(invalid.length, 5);
  assert.deepEqual(invalid.map((error) => (error.details as { attemptsLeft: number }).attemptsLeft).sort(), [0, 1, 2, 3, 4]);
  assert.equal(errors.filter((error) => error.code === 'OTP_LOCKED').length, 3);
  const request = await prisma.otpRequest.findFirstOrThrow({ where: { phone } });
  assert.equal(request.attempts, 5);
  await assert.rejects(verifyOtp({ phone, code }), errorCode('OTP_LOCKED'));
  assert.equal(await prisma.user.count({ where: { phone } }), 0);
});

test('expired codes cannot create an account or a session', async () => {
  const phone = '9881000006';
  await sendOtp(phone);
  await prisma.otpRequest.updateMany({ where: { phone }, data: { expiresAt: new Date(Date.now() - 1_000) } });
  await assert.rejects(verifyOtp({ phone, code: sentCode(phone) }), errorCode('OTP_EXPIRED'));
  assert.equal(await prisma.user.count({ where: { phone } }), 0);
});

test('the hourly cap rejects the sixth send without contacting the provider', async () => {
  const phone = '9881000007';
  for (let attempt = 0; attempt < 5; attempt++) {
    await allowResend(phone);
    await sendOtp(phone);
  }
  await allowResend(phone);
  await assert.rejects(sendOtp(phone), errorCode('OTP_LIMIT'));
  assert.equal(sms.filter((entry) => entry.phone === phone).length, 5);
  assert.equal(await prisma.otpRequest.count({ where: { phone } }), 5);
});

test('a provider failure rolls back the new request, preserves the previous code and permits retry', async () => {
  const phone = '9881000008';
  await sendOtp(phone);
  const previousCode = sentCode(phone);
  await allowResend(phone);
  failedPhones.add(phone);
  await assert.rejects(sendOtp(phone), errorCode('OTP_SEND_FAILED'));
  assert.equal(await prisma.otpRequest.count({ where: { phone } }), 1);
  const previous = await prisma.otpRequest.findFirstOrThrow({ where: { phone } });
  assert.equal(previous.consumed, false);
  assert.equal((await verifyOtp({ phone, code: previousCode })).user.phone, phone);
  failedPhones.delete(phone);
  await sendOtp(phone);
  assert.equal(await prisma.otpRequest.count({ where: { phone } }), 2);
  const retried = await verifyOtp({ phone, code: sentCode(phone) });
  assert.equal(retried.isNewUser, false);
});

test('configured customer test login uses its fixed code without invoking the SMS provider', async () => {
  const phone = '9990000001';
  await sendOtp(phone);
  assert.equal(sms.filter((entry) => entry.phone === phone).length, 0);
  const session = await verifyOtp({ phone, code: testOtp });
  assert.equal(session.user.role, 'CUSTOMER');
  await allowResend(phone);
  await sendOtp(phone);
  assert.equal(sms.filter((entry) => entry.phone === phone).length, 0);
  assert.equal((await verifyOtp({ phone, code: testOtp })).isNewUser, false);
});

test('admin, manager and delivery accounts on the test list always invoke the real provider path', async () => {
  const staff: { phone: string; role: Role }[] = [
    { phone: '9990000002', role: 'ADMIN' },
    { phone: '9990000003', role: 'STORE_MANAGER' },
    { phone: '9990000004', role: 'DELIVERY' },
  ];
  for (const { phone, role } of staff) {
    await createUser(phone, role);
    await sendOtp(phone);
    assert.equal(sms.filter((entry) => entry.phone === phone).length, 1);
    const code = sentCode(phone);
    if (code !== testOtp) await assert.rejects(verifyOtp({ phone, code: testOtp }), errorCode('OTP_INVALID'));
    const session = await verifyOtp({ phone, code, staffOnly: role !== 'DELIVERY' });
    assert.equal(session.user.role, role);
    assert.equal(session.isNewUser, false);
  }
});

test('staff-only verification refuses unknown and customer numbers without issuing tokens', async () => {
  for (const [index, existing] of [false, true].entries()) {
    const phone = `988100001${index}`;
    if (existing) await createUser(phone);
    await sendOtp(phone);
    await assert.rejects(verifyOtp({ phone, code: sentCode(phone), staffOnly: true }), errorCode('NOT_STAFF'));
    const user = await prisma.user.findUnique({ where: { phone } });
    assert.equal(Boolean(user), existing);
    if (user) assert.equal(await prisma.refreshToken.count({ where: { userId: user.id } }), 0);
  }
});

test('blocked accounts cannot receive a login session after correct verification', async () => {
  const phone = '9881000012';
  const user = await createUser(phone, 'CUSTOMER', true);
  await sendOtp(phone);
  await assert.rejects(verifyOtp({ phone, code: sentCode(phone) }), errorCode('BLOCKED'));
  assert.equal(await prisma.refreshToken.count({ where: { userId: user.id } }), 0);
});

test('promotion to staff invalidates an outstanding customer test code', async () => {
  const phone = '9990000005';
  const user = await createUser(phone);
  await sendOtp(phone);
  assert.equal(sms.some((entry) => entry.phone === phone), false);
  await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
  await assert.rejects(verifyOtp({ phone, code: testOtp, staffOnly: true }), errorCode('OTP_INVALID'));
  assert.equal(await prisma.refreshToken.count({ where: { userId: user.id } }), 0);
  await allowResend(phone);
  await sendOtp(phone);
  const session = await verifyOtp({ phone, code: sentCode(phone), staffOnly: true });
  assert.equal(session.user.role, 'ADMIN');
});
