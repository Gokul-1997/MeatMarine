import crypto from 'node:crypto';

export const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

export const hmacSha256 = (secret: string, value: string) =>
  crypto.createHmac('sha256', secret).update(value).digest('hex');

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export const randomToken = (bytes = 48) => crypto.randomBytes(bytes).toString('hex');

export const randomDigits = (length: number) =>
  Array.from({ length }, () => crypto.randomInt(0, 10)).join('');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion
export const randomCode = (length: number) =>
  Array.from({ length }, () => ALPHABET[crypto.randomInt(0, ALPHABET.length)]).join('');
