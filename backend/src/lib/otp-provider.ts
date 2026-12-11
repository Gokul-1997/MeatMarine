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

/** MSG91 (India) – sends our generated OTP using a DLT approved template. */
const msg91Provider: OtpProvider = {
  async send(phone, code) {
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('template_id', env.MSG91_TEMPLATE_ID);
    url.searchParams.set('mobile', `91${phone}`);
    url.searchParams.set('otp', code);
    let res: Response;
    try {
      res = await fetch(url, { method: 'POST', headers: { authkey: env.MSG91_AUTH_KEY }, signal: AbortSignal.timeout(10_000) });
    } catch (err) {
      logger.error({ err }, 'MSG91 OTP request failed');
      throw sendFailed();
    }
    // MSG91 can answer HTTP 200 with {"type":"error",...}, so check the body as well as the status
    const text = await res.text();
    let body: { type?: string; message?: string } = {};
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      /* not JSON – rely on the HTTP status */
    }
    if (!res.ok || body.type === 'error') {
      logger.error({ status: res.status, body: text.slice(0, 500) }, 'MSG91 OTP send failed');
      throw sendFailed();
    }
  },
};

export const otpProvider: OtpProvider = env.OTP_PROVIDER === 'msg91' ? msg91Provider : consoleProvider;
