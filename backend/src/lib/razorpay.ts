import Razorpay from 'razorpay';
import { env, paymentsMocked } from '../config/env';
import { hmacSha256, randomCode, safeEqual } from './crypto';
import { logger } from './logger';

const client = paymentsMocked
  ? null
  : new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });

export const paymentKeyId = paymentsMocked ? 'mock' : env.RAZORPAY_KEY_ID;

export async function createGatewayOrder(amountPaise: number, receipt: string) {
  if (!client) return { id: `order_mock_${randomCode(14)}`, amount: amountPaise, currency: 'INR' };
  const order = await client.orders.create({ amount: amountPaise, currency: 'INR', receipt, payment_capture: true });
  return { id: order.id, amount: Number(order.amount), currency: order.currency };
}

/** Checkout signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret) */
export function verifyCheckoutSignature(gatewayOrderId: string, paymentId: string, signature: string) {
  if (paymentsMocked) return signature === 'mock';
  return safeEqual(hmacSha256(env.RAZORPAY_KEY_SECRET, `${gatewayOrderId}|${paymentId}`), signature);
}

export function verifyWebhookSignature(rawBody: string, signature: string) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return false;
  return safeEqual(hmacSha256(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);
}

/** Returns the captured payment id for a gateway order, if any (checked before auto-cancelling unpaid orders). */
export async function findCapturedPayment(gatewayOrderId: string): Promise<string | null> {
  if (!client) return null;
  try {
    const payments = await client.orders.fetchPayments(gatewayOrderId);
    const captured = payments.items.find((p) => p.status === 'captured');
    return captured ? captured.id : null;
  } catch (err) {
    logger.warn({ err, gatewayOrderId }, 'Could not fetch Razorpay payments');
    return null;
  }
}

export async function refundPayment(paymentId: string, amountPaise: number, notes: Record<string, string>) {
  if (!client) {
    logger.info({ paymentId, amountPaise }, '💸 [mock] refund issued');
    return { id: `rfnd_mock_${randomCode(10)}` };
  }
  const refund = await client.payments.refund(paymentId, { amount: amountPaise, notes });
  return { id: refund.id };
}
