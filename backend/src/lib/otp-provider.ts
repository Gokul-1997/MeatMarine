import { env } from '../config/env';
import { AppError } from './errors';
import { logger } from './logger';

export interface OtpProvider {
  send(phone: string, code: string): Promise<void>;
}

const sendFailed = () => new AppError(502, 'OTP_SEND_FAILED', 'Could not send the OTP right now. Please try again in a minute.');

/** Development only: prints the OTP in the server log. */
const consoleProvider: OtpProvider = {
  async send(phone, code) {
    logger.info(`📱 OTP for +91${phone}: ${code}`);
  },
};

type Msg91Config = { authKey: string; templateId: string };
type Msg91Failure = { reason: 'request_failed' | 'invalid_response' | 'provider_rejected'; status?: number };
type Msg91Dependencies = {
  fetch?: typeof globalThis.fetch;
  logError?: (details: Msg91Failure, message: string) => void;
};

/** MSG91 delivers our OTP; the app's backend owns verification, expiry and single use. */
export function createMsg91Provider(config: Msg91Config, dependencies: Msg91Dependencies = {}): OtpProvider {
  const request = dependencies.fetch ?? globalThis.fetch;
  const logError = dependencies.logError ?? ((details, message) => logger.error(details, message));

  return {
    async send(phone, code) {
      const url = new URL('https://control.msg91.com/api/v5/otp');
      url.searchParams.set('template_id', config.templateId);
      url.searchParams.set('mobile', `91${phone}`);
      url.searchParams.set('otp', code);
      url.searchParams.set('otp_length', '6');
      url.searchParams.set('otp_expiry', '5');
      let res: Response;
      try {
        res = await request(url, {
          method: 'POST',
          headers: { authkey: config.authKey, accept: 'application/json', 'content-type': 'application/json' },
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        // Fetch errors can include the URL (phone/code) or headers. Never log the raw error.
        logError({ reason: 'request_failed' }, 'MSG91 OTP send failed');
        throw sendFailed();
      }

      if (!res.ok) {
        logError({ reason: 'provider_rejected', status: res.status }, 'MSG91 OTP send failed');
        throw sendFailed();
      }
      let body: unknown;
      try {
        // The request's abort signal also bounds response-body reads.
        body = await res.json();
      } catch {
        logError({ reason: 'invalid_response', status: res.status }, 'MSG91 OTP send failed');
        throw sendFailed();
      }
      // MSG91 can return HTTP 200 for errors. Only its explicit success response is accepted.
      if (!body || typeof body !== 'object' || Array.isArray(body) || !('type' in body) || body.type !== 'success') {
        logError({ reason: 'provider_rejected', status: res.status }, 'MSG91 OTP send failed');
        throw sendFailed();
      }
    },
  };
}

const msg91Provider = createMsg91Provider({ authKey: env.MSG91_AUTH_KEY, templateId: env.MSG91_TEMPLATE_ID });

export const otpProvider: OtpProvider = env.OTP_PROVIDER === 'msg91' ? msg91Provider : consoleProvider;
