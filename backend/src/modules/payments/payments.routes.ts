import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, notFound } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { verifyCheckoutSignature, verifyWebhookSignature } from '../../lib/razorpay';
import { requireAuth } from '../../middleware/auth';
import { getOrderForUser, markOrderPaid } from '../orders/orders.service';

export const paymentsRouter = Router();

/** Called by the app after Razorpay checkout succeeds. */
paymentsRouter.post('/verify', requireAuth, async (req, res) => {
  const body = z
    .object({
      gatewayOrderId: z.string().min(5),
      paymentId: z.string().min(3),
      signature: z.string().min(3),
    })
    .parse(req.body);
  const order = await prisma.order.findUnique({ where: { razorpayOrderId: body.gatewayOrderId } });
  if (!order || order.userId !== req.user!.id) throw notFound('Order');
  if (!verifyCheckoutSignature(body.gatewayOrderId, body.paymentId, body.signature)) {
    throw badRequest('Payment verification failed', undefined, 'PAYMENT_SIGNATURE');
  }
  await markOrderPaid(body.gatewayOrderId, body.paymentId);
  res.json({ order: await getOrderForUser(order.id, req.user!.id) });
});

/**
 * Razorpay webhook (configure "payment.captured" and "order.paid" events).
 * Uses the raw body captured in app.ts for signature verification.
 */
paymentsRouter.post('/webhook', async (req, res) => {
  const signature = req.header('x-razorpay-signature') ?? '';
  if (!req.rawBody || !verifyWebhookSignature(req.rawBody, signature)) {
    logger.warn('Rejected Razorpay webhook with invalid signature');
    return res.status(400).json({ ok: false });
  }
  const event = req.body as {
    event: string;
    payload?: { payment?: { entity?: { id: string; order_id: string; status: string } } };
  };
  const payment = event.payload?.payment?.entity;
  if (payment && (event.event === 'payment.captured' || event.event === 'order.paid')) {
    try {
      await markOrderPaid(payment.order_id, payment.id);
    } catch (err) {
      logger.warn({ err, event: event.event }, 'Webhook could not mark order paid');
    }
  }
  res.json({ ok: true });
});
