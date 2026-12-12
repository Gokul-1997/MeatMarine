/**
 * Offline MSG91 configuration preflight by default.
 * --send --phone=YOUR_10_DIGIT_MOBILE explicitly requests one real test SMS.
 * This delivery check does not create a backend login challenge or session.
 */
import { randomInt } from 'node:crypto';

const usage = `MSG91 setup check

  npm run msg91:check
  npm run msg91:check -- --send --phone=YOUR_10_DIGIT_MOBILE

Without --send this command makes no MSG91 request and sends no SMS.
--send requests one real SMS and may use account credits.
The phone must be a 10-digit Indian mobile number beginning with 6–9.
Auth keys, phone numbers and OTP values are never printed.`;

function parseArgs(args: string[]) {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) return { help: true, send: false, phone: '' };
  let send = false;
  let phone = '';
  let hasPhone = false;
  for (const arg of args) {
    if (arg === '--send' && !send) send = true;
    else if (arg.startsWith('--phone=') && !hasPhone) {
      hasPhone = true;
      phone = arg.slice('--phone='.length);
    }
    else throw new Error('Invalid or repeated argument. Use --help for usage.');
  }
  if (send && !/^[6-9]\d{9}$/.test(phone)) throw new Error('--send requires --phone with a valid 10-digit Indian mobile number.');
  if (!send && hasPhone) throw new Error('--phone requires --send. No SMS was sent.');
  return { help: false, send, phone };
}

async function main() {
  let options: ReturnType<typeof parseArgs>;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    // Argument errors are our fixed messages; never echo user-supplied argument values.
    console.error(error instanceof Error ? error.message : 'Invalid arguments. Use --help for usage.');
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    console.log(usage);
    return;
  }

  const { env } = await import('../src/config/env');
  const hasAuthKey = Boolean(env.MSG91_AUTH_KEY);
  const hasTemplate = Boolean(env.MSG91_TEMPLATE_ID);
  console.log(`MSG91_AUTH_KEY: ${hasAuthKey ? 'configured' : 'missing'}`);
  console.log(`MSG91_TEMPLATE_ID: ${hasTemplate ? 'configured' : 'missing'}`);
  console.log(`OTP_PROVIDER: ${env.OTP_PROVIDER}`);
  console.log('OTP format: 6 digits; expiry: 5 minutes.');

  if (!hasAuthKey || !hasTemplate) {
    console.error('Configure MSG91_AUTH_KEY and the MSG91 OTP template ID in backend/.env. No SMS was sent.');
    process.exitCode = 1;
    return;
  }

  if (!options.send) {
    console.log('Local configuration is ready for a delivery test. No network request was made and no SMS was sent.');
    console.log('Confirm DLT approval, sender, matching OTP template text and SMS balance in MSG91.');
    console.log('Run with --send and --phone to request one test SMS.');
    return;
  }

  const { createMsg91Provider } = await import('../src/lib/otp-provider');
  const provider = createMsg91Provider({ authKey: env.MSG91_AUTH_KEY, templateId: env.MSG91_TEMPLATE_ID });
  await provider.send(options.phone, String(randomInt(100_000, 1_000_000)));
  console.log('MSG91 accepted one test SMS request. Acceptance does not confirm delivery.');
  console.log('Confirm the SMS arrived and check MSG91 OTP logs for delivery status.');
  console.log('This test code cannot log in to the app. Test app send and verify separately after enabling MSG91.');
}

void main().catch(() => {
  // Provider/network errors may include phone numbers, OTPs or credentials; do not print them.
  console.error('MSG91 check failed. Check backend configuration and MSG91 OTP logs; no automatic retry was made.');
  process.exitCode = 1;
});
