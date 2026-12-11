import 'dotenv/config';
import { z } from 'zod';

const int = (def: number) => z.coerce.number().int().default(def);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: int(4000),
  // 0.0.0.0 lets phones on your Wi-Fi reach the dev server; on a server use 127.0.0.1 behind nginx
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGINS: z.string().default('*'),
  APP_TIMEZONE: z.string().default('Asia/Kolkata'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(8),
  JWT_REFRESH_SECRET: z.string().min(8),
  OTP_SECRET: z.string().min(8),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: int(30),

  OTP_PROVIDER: z.enum(['console', 'msg91']).default('console'),
  // Production only: "yes" keeps OTPs in the server log (random codes) while SMS is being set up.
  // Customers cannot log in in this mode, so it is safe for testing a live server before launch.
  ALLOW_CONSOLE_OTP: z.enum(['yes', 'no']).default('no'),
  DEV_FIXED_OTP: z.string().optional().default(''),
  MSG91_AUTH_KEY: z.string().optional().default(''),
  MSG91_TEMPLATE_ID: z.string().optional().default(''),

  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  MIN_ORDER_VALUE: int(19900),
  DELIVERY_FEE: int(3900),
  FREE_DELIVERY_ABOVE: int(49900),
  EXPRESS_FEE: int(2900),
  REFERRAL_REWARD: int(10000),
  PAYMENT_TIMEOUT_MINUTES: int(15),
  SLOT_PREP_MINUTES: int(60),
  WEIGHT_TOLERANCE_PERCENT: int(2),
  CANCEL_WINDOW_STATUSES: z.string().default('PLACED,CONFIRMED'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';

/** Mock payments run when Razorpay keys are missing (development, or a production server in pre-launch test mode). */
export const paymentsMocked = !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET;

/**
 * Pre-launch test mode on a production server: OTPs only go to the server log, so no customer can log in.
 * Simulated payments are allowed only in this mode – as soon as real SMS OTP is switched on, Razorpay keys are required.
 */
export const preLaunchMode = isProd && env.OTP_PROVIDER === 'console';

function fail(message: string): never {
  console.error(`❌ ${message}`);
  process.exit(1);
}

if (isProd) {
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'OTP_SECRET'] as const) {
    if (env[key].length < 32 || env[key].includes('change-me')) fail(`${key} must be a long random value in production (openssl rand -hex 32)`);
  }
  if (env.OTP_PROVIDER === 'console' && env.ALLOW_CONSOLE_OTP !== 'yes') {
    fail('OTP_PROVIDER=console is not allowed in production. Set OTP_PROVIDER=msg91, or ALLOW_CONSOLE_OTP=yes while testing before launch');
  }
  if (env.OTP_PROVIDER === 'msg91' && (!env.MSG91_AUTH_KEY || !env.MSG91_TEMPLATE_ID)) {
    fail('MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required when OTP_PROVIDER=msg91');
  }
  if (paymentsMocked && !preLaunchMode) {
    fail('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are required once real SMS OTP is on (use rzp_test_ keys while testing)');
  }
}

export const cancelWindowStatuses = env.CANCEL_WINDOW_STATUSES.split(',').map((s) => s.trim());
