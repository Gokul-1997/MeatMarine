import type { OrderStatus, PaymentMethod, Prisma } from '@prisma/client';
import { cancelWindowStatuses, env, paymentsMocked } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors';
import { distanceKm } from '../../lib/geo';
import { randomDigits } from '../../lib/crypto';
import { logger } from '../../lib/logger';
import { notifyUser } from '../../lib/notify';
import { nowInZone } from '../../lib/time';
import {
  createGatewayOrder,
  findCapturedPayment,
  paymentKeyId,
  refundPayment,
} from '../../lib/razorpay';
import { evaluateCoupon, quoteCart, type CartItemInput } from '../cart/pricing.service';
import { getActiveStore } from '../stores/stores.service';
import { resolveDelivery } from '../stores/slots.service';
import { creditWallet, debitWallet } from '../wallet/wallet.service';

// ───────────── Presentation helpers ─────────────

export const STATUS_COPY: Record<OrderStatus, { title: string; body: (n: string) => string }> = {
  PENDING_PAYMENT: { title: 'Awaiting payment', body: (n) => `Complete payment to confirm order #${n}` },
  PLACED: { title: 'Order placed', body: (n) => `We've received your order #${n}. Sit back & relax!` },
  CONFIRMED: { title: 'Order confirmed', body: (n) => `Our store has confirmed order #${n}` },
  PACKING: { title: 'Cleaning & packing', body: () => 'Your order is being freshly cleaned, cut & packed' },
  OUT_FOR_DELIVERY: { title: 'Out for delivery', body: () => 'Your order is on the way! 🛵' },
  DELIVERED: { title: 'Delivered', body: () => 'Enjoy your meal! Tap to rate your order ⭐' },
  CANCELLED: { title: 'Order cancelled', body: (n) => `Order #${n} has been cancelled` },
};

const TIMELINE: OrderStatus[] = ['PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

const ADMIN_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PLACED: ['CONFIRMED', 'PACKING'],
  CONFIRMED: ['PACKING'],
  PACKING: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
};

export const orderInclude = {
  items: { include: { variant: { select: { product: { select: { kind: true, slug: true } } } } } },
  events: { orderBy: { createdAt: 'asc' } },
  store: { select: { id: true, name: true, phone: true, address: true } },
  review: true,
  deliveryPartner: { select: { id: true, name: true, phone: true } },
} satisfies Prisma.OrderInclude;

type OrderFull = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function serializeOrder(order: OrderFull) {
  const eventAt = (s: OrderStatus) => order.events.find((e) => e.status === s)?.createdAt ?? null;
  const reachedIndex = TIMELINE.reduce((acc, s, i) => (eventAt(s) ? i : acc), -1);
  return {
    ...order,
    statusLabel: STATUS_COPY[order.status].title,
    timeline: TIMELINE.map((status, i) => ({
      status,
      title: STATUS_COPY[status].title,
      at: eventAt(status),
      done: order.status !== 'CANCELLED' && i <= reachedIndex,
      current: order.status === status,
    })),
    canCancel: cancelWindowStatuses.includes(order.status),
    canReview: order.status === 'DELIVERED' && !order.review,
    canRetryPayment: order.status === 'PENDING_PAYMENT' && !!order.razorpayOrderId,
  };
}

async function loadOrder(id: string) {
  const order = await prisma.order.findUnique({ where: { id }, include: orderInclude });
  if (!order) throw notFound('Order');
  return order;
}

export async function getOrderForUser(id: string, userId: string) {
  const order = await loadOrder(id);
  if (order.userId !== userId) throw notFound('Order');
  return serializeOrder(order);
}

async function nextOrderNumber() {
  const ymd = nowInZone().date.slice(2).replace(/-/g, '');
  for (let i = 0; i < 5; i++) {
    const candidate = `MM${ymd}${randomDigits(5)}`;
    const exists = await prisma.order.findUnique({ where: { orderNumber: candidate }, select: { id: true } });
    if (!exists) return candidate;
  }
  throw new Error('Could not allocate order number');
}

function paymentPayload(order: { razorpayOrderId: string | null; payable: number; orderNumber: string }, user: { phone: string; name: string | null; email: string | null }) {
  return {
    provider: 'razorpay' as const,
    mock: paymentsMocked,
    keyId: paymentKeyId,
    gatewayOrderId: order.razorpayOrderId!,
    amount: order.payable,
    currency: 'INR',
    name: 'Meat Marine',
    description: `Order #${order.orderNumber}`,
    prefill: { contact: `+91${user.phone}`, name: user.name ?? '', email: user.email ?? '' },
  };
}

// ───────────── Place order ─────────────

export interface PlaceOrderInput {
  storeId: string;
  addressId: string;
  items: CartItemInput[];
  couponCode?: string | null;
  useWallet: boolean;
  deliveryType: 'EXPRESS' | 'SCHEDULED';
  slotDate?: string | null;
  slotStart?: string | null;
  paymentMethod: Exclude<PaymentMethod, 'WALLET'>;
  instructions?: string | null;
  expectedPayable?: number;
}

export async function placeOrder(userId: string, input: PlaceOrderInput) {
  const store = await getActiveStore(input.storeId);
  const [address, user] = await Promise.all([
    prisma.address.findFirst({ where: { id: input.addressId, userId, isDeleted: false } }),
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
  ]);
  if (!address) throw notFound('Address');
  const dist = distanceKm(address.lat, address.lng, store.lat, store.lng);
  if (dist > store.deliveryRadiusKm && !store.pincodes.includes(address.pincode)) {
    throw badRequest('This address is outside our delivery area. Please choose another address.', undefined, 'NOT_SERVICEABLE');
  }

  const delivery = await resolveDelivery(store, input);
  const quote = await quoteCart({
    userId,
    storeId: store.id,
    items: input.items,
    couponCode: input.couponCode,
    autoApplyBestCoupon: false,
    useWallet: input.useWallet,
    deliveryType: input.deliveryType,
  });
  if (!quote.canCheckout) {
    throw badRequest(quote.issues[0] ?? 'Please review your cart', { issues: quote.issues }, 'CART_INVALID');
  }
  if (input.couponCode && !quote.coupon?.valid) {
    throw badRequest(quote.coupon?.message ?? 'Invalid coupon', undefined, 'COUPON_INVALID');
  }
  if (input.expectedPayable !== undefined && input.expectedPayable !== quote.summary.payable) {
    throw new AppError(409, 'PRICE_CHANGED', 'Prices were updated. Please review your cart before paying.');
  }

  const s = quote.summary;
  const paymentMethod: PaymentMethod = s.payable === 0 ? 'WALLET' : input.paymentMethod;
  const isOnline = paymentMethod === 'RAZORPAY';
  const initialStatus: OrderStatus = isOnline ? 'PENDING_PAYMENT' : 'PLACED';
  const orderNumber = await nextOrderNumber();

  const coupon = quote.coupon?.valid ? await prisma.coupon.findUnique({ where: { code: quote.coupon.code } }) : null;

  const created = await prisma.$transaction(async (tx) => {
    // 1. Re-validate the coupon inside the transaction (usage limits may have changed)
    if (coupon) {
      const check = await evaluateCoupon(tx, coupon, { userId, itemsTotal: s.itemsTotal });
      if (!check.ok) throw badRequest(check.reason, undefined, 'COUPON_INVALID');
    }

    // 2. Reserve stock atomically – fails if someone else bought the last piece
    const perVariant = new Map<string, number>();
    for (const l of quote.lines) perVariant.set(l.variantId, (perVariant.get(l.variantId) ?? 0) + l.quantity);
    for (const [variantId, qty] of perVariant) {
      const r = await tx.inventory.updateMany({
        where: { storeId: store.id, variantId, quantity: { gte: qty } },
        data: { quantity: { decrement: qty } },
      });
      if (!r.count) throw new AppError(409, 'OUT_OF_STOCK', 'Some items just went out of stock. Please review your cart.');
    }

    // 3. Create the order
    const order = await tx.order.create({
      data: {
        orderNumber,
        userId,
        storeId: store.id,
        addressSnapshot: {
          label: address.label, name: address.name, phone: address.phone, line1: address.line1,
          line2: address.line2, landmark: address.landmark, city: address.city, pincode: address.pincode,
          lat: address.lat, lng: address.lng,
        },
        status: initialStatus,
        deliveryType: input.deliveryType,
        slotDate: delivery.slotDate,
        slotStart: delivery.slotStart,
        slotEnd: delivery.slotEnd,
        expectedBy: delivery.expectedBy,
        itemsMrpTotal: s.itemsMrpTotal,
        itemsTotal: s.itemsTotal,
        couponDiscount: s.couponDiscount,
        deliveryFee: s.deliveryFee,
        walletUsed: s.walletUsed,
        payable: s.payable,
        couponCode: coupon?.code ?? null,
        paymentMethod,
        paymentStatus: paymentMethod === 'WALLET' ? 'PAID' : 'PENDING',
        instructions: input.instructions?.trim() || null,
        items: {
          create: quote.lines.map((l) => ({
            productId: l.productId!,
            variantId: l.variantId,
            productName: l.productName,
            variantLabel: l.variantLabel,
            cutOptionId: l.cutOptionId,
            cutOptionName: l.cutOptionName,
            imageUrl: l.imageUrl,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            unitMrp: l.unitMrp,
            lineTotal: l.lineTotal,
            grossWeightG: l.grossWeightG,
            netWeightG: l.netWeightG,
          })),
        },
        events: { create: { status: initialStatus } },
      },
    });

    // 4. Wallet + coupon bookkeeping
    if (s.walletUsed > 0) await debitWallet(tx, userId, s.walletUsed, `Paid for order #${orderNumber}`, order.id);
    if (coupon) await tx.couponRedemption.create({ data: { couponId: coupon.id, userId, orderId: order.id } });
    return order;
  });

  if (isOnline) {
    try {
      const gw = await createGatewayOrder(s.payable, orderNumber);
      const updated = await prisma.order.update({ where: { id: created.id }, data: { razorpayOrderId: gw.id } });
      return { order: await getOrderForUser(created.id, userId), payment: paymentPayload(updated, user) };
    } catch (err) {
      logger.error({ err }, 'Payment gateway order creation failed');
      await cancelOrder(created.id, { actor: 'SYSTEM', reason: 'Payment gateway error' });
      throw new AppError(502, 'PAYMENT_GATEWAY', 'Could not start payment. Please try again.');
    }
  }

  void notifyUser(userId, {
    title: STATUS_COPY.PLACED.title,
    body: STATUS_COPY.PLACED.body(orderNumber),
    data: { type: 'order', orderId: created.id },
  });
  return { order: await getOrderForUser(created.id, userId), payment: null };
}

export async function retryPayment(orderId: string, userId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, userId }, include: { user: true } });
  if (!order) throw notFound('Order');
  if (order.status !== 'PENDING_PAYMENT' || !order.razorpayOrderId) {
    throw conflict('This order is not awaiting payment');
  }
  return { payment: paymentPayload(order, order.user) };
}

// ───────────── Payment confirmation ─────────────

/** Idempotent: safe to call from the app callback AND the Razorpay webhook. */
export async function markOrderPaid(gatewayOrderId: string, paymentId: string) {
  const order = await prisma.order.findUnique({ where: { razorpayOrderId: gatewayOrderId } });
  if (!order) throw notFound('Order');

  if (order.status === 'CANCELLED' && order.paymentStatus !== 'PAID' && order.paymentStatus !== 'REFUNDED') {
    // Paid after we auto-cancelled (e.g. bank delay) → refund straight away
    await refundPayment(paymentId, order.payable, { reason: 'late_payment', order: order.orderNumber });
    await prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: 'REFUNDED', razorpayPaymentId: paymentId },
    });
    void notifyUser(order.userId, {
      title: 'Refund initiated',
      body: `Payment for cancelled order #${order.orderNumber} is being refunded to your account.`,
      data: { type: 'order', orderId: order.id },
    });
    return { orderId: order.id, status: 'CANCELLED' as const };
  }

  const updated = await prisma.order.updateMany({
    where: { id: order.id, status: 'PENDING_PAYMENT' },
    data: { status: 'PLACED', paymentStatus: 'PAID', razorpayPaymentId: paymentId },
  });
  if (updated.count) {
    await prisma.orderEvent.create({ data: { orderId: order.id, status: 'PLACED', note: 'Payment received' } });
    void notifyUser(order.userId, {
      title: STATUS_COPY.PLACED.title,
      body: STATUS_COPY.PLACED.body(order.orderNumber),
      data: { type: 'order', orderId: order.id },
    });
  }
  return { orderId: order.id, status: 'PLACED' as const };
}

// ───────────── Cancellation & refunds ─────────────

export async function cancelOrder(
  orderId: string,
  opts: { actor: 'CUSTOMER' | 'ADMIN' | 'SYSTEM'; reason: string; refundTo?: 'WALLET' | 'SOURCE'; userId?: string },
) {
  const allowed: OrderStatus[] =
    opts.actor === 'SYSTEM'
      ? ['PENDING_PAYMENT']
      : opts.actor === 'CUSTOMER'
        ? (cancelWindowStatuses as OrderStatus[])
        : ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'];
  const refundTo = opts.refundTo ?? 'WALLET';

  let sourceRefund: { paymentId: string; amount: number; orderNumber: string } | null = null;

  const order = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order || (opts.userId && order.userId !== opts.userId)) throw notFound('Order');

    const changed = await tx.order.updateMany({
      where: { id: orderId, status: { in: allowed } },
      data: { status: 'CANCELLED', cancelReason: opts.reason },
    });
    if (!changed.count) throw conflict('This order can no longer be cancelled. Please contact support.');

    // restore stock
    for (const item of order.items) {
      await tx.inventory.upsert({
        where: { storeId_variantId: { storeId: order.storeId, variantId: item.variantId } },
        create: { storeId: order.storeId, variantId: item.variantId, quantity: item.quantity },
        update: { quantity: { increment: item.quantity } },
      });
    }
    await tx.couponRedemption.deleteMany({ where: { orderId } });

    // refunds
    if (order.walletUsed > 0) {
      await creditWallet(tx, order.userId, order.walletUsed, `Refund for cancelled order #${order.orderNumber}`, order.id);
    }
    const onlineRefund = order.payable - order.weightRefund;
    if (order.paymentMethod === 'RAZORPAY' && order.paymentStatus === 'PAID' && onlineRefund > 0) {
      if (refundTo === 'WALLET' || !order.razorpayPaymentId) {
        await creditWallet(tx, order.userId, onlineRefund, `Refund for cancelled order #${order.orderNumber}`, order.id);
      } else {
        sourceRefund = { paymentId: order.razorpayPaymentId, amount: onlineRefund, orderNumber: order.orderNumber };
      }
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'REFUNDED' } });
    } else if (order.paymentStatus === 'PENDING') {
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'FAILED' } });
    }

    await tx.orderEvent.create({ data: { orderId, status: 'CANCELLED', note: opts.reason } });
    return order;
  });

  if (sourceRefund) {
    const r = sourceRefund as { paymentId: string; amount: number; orderNumber: string };
    await refundPayment(r.paymentId, r.amount, { order: r.orderNumber, reason: opts.reason });
  }

  if (opts.actor !== 'SYSTEM' || order.walletUsed > 0) {
    void notifyUser(order.userId, {
      title: STATUS_COPY.CANCELLED.title,
      body:
        order.paymentStatus === 'PAID' || order.walletUsed > 0
          ? `Order #${order.orderNumber} was cancelled. Your refund has been processed.`
          : STATUS_COPY.CANCELLED.body(order.orderNumber),
      data: { type: 'order', orderId },
    });
  }
  return serializeOrder(await loadOrder(orderId));
}

// ───────────── Store operations ─────────────

export async function updateOrderStatus(orderId: string, next: OrderStatus, note?: string) {
  const order = await loadOrder(orderId);
  if (!ADMIN_TRANSITIONS[order.status]?.includes(next)) {
    throw badRequest(`Cannot move order from ${order.status} to ${next}`, undefined, 'INVALID_TRANSITION');
  }

  await prisma.$transaction(async (tx) => {
    const r = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: {
        status: next,
        ...(next === 'DELIVERED'
          ? { deliveredAt: new Date(), ...(order.paymentMethod === 'COD' ? { paymentStatus: 'PAID' as const } : {}) }
          : {}),
      },
    });
    if (!r.count) throw conflict('Order was updated by someone else. Please refresh.');
    await tx.orderEvent.create({ data: { orderId, status: next, note } });

    // Referral reward: both users get wallet cash when the invited friend's FIRST order is delivered
    if (next === 'DELIVERED') {
      const customer = await tx.user.findUniqueOrThrow({ where: { id: order.userId } });
      const delivered = await tx.order.count({ where: { userId: order.userId, status: 'DELIVERED' } });
      if (customer.referredById && delivered === 1 && env.REFERRAL_REWARD > 0) {
        await creditWallet(tx, customer.referredById, env.REFERRAL_REWARD, `Referral reward – friend's first order`);
        await creditWallet(tx, customer.id, env.REFERRAL_REWARD, 'Referral reward – welcome bonus');
      }
    }
  });

  void notifyUser(order.userId, {
    title: STATUS_COPY[next].title,
    body: STATUS_COPY[next].body(order.orderNumber),
    data: { type: 'order', orderId },
  });
  return serializeOrder(await loadOrder(orderId));
}

/**
 * Fair Weight Guarantee: the store records the actual packed weight. If it is short of the
 * ordered weight by more than the tolerance, the difference is refunded automatically.
 */
export async function recordActualWeight(orderId: string, itemId: string, actualWeightG: number) {
  const order = await loadOrder(orderId);
  if (!['PLACED', 'CONFIRMED', 'PACKING'].includes(order.status)) {
    throw badRequest('Weight can only be recorded before the order leaves the store');
  }
  const item = order.items.find((i) => i.id === itemId);
  if (!item) throw notFound('Order item');
  if (item.actualWeightG !== null) throw conflict('Weight already recorded for this item');

  const expected = item.grossWeightG * item.quantity;
  const shortfall = expected - actualWeightG;
  const tolerance = (expected * env.WEIGHT_TOLERANCE_PERCENT) / 100;
  const refund = shortfall > tolerance ? Math.round((item.lineTotal * shortfall) / expected) : 0;

  await prisma.$transaction(async (tx) => {
    await tx.orderItem.update({ where: { id: itemId }, data: { actualWeightG } });
    if (refund <= 0) return;
    if (order.paymentStatus === 'PAID') {
      await creditWallet(tx, order.userId, refund, `Fair weight refund – ${item.productName}`, order.id);
      await tx.order.update({ where: { id: orderId }, data: { weightRefund: { increment: refund } } });
    } else {
      // Cash on delivery: simply collect less
      await tx.order.update({
        where: { id: orderId },
        data: { weightRefund: { increment: refund }, payable: Math.max(0, order.payable - refund) },
      });
    }
  });

  if (refund > 0) {
    void notifyUser(order.userId, {
      title: 'Fair weight refund 💰',
      body: `${item.productName} weighed ${actualWeightG} g (ordered ${expected} g). ₹${(refund / 100).toFixed(2)} ${
        order.paymentStatus === 'PAID' ? 'added to your wallet' : 'reduced from your bill'
      }.`,
      data: { type: 'order', orderId },
    });
  }
  return { refund, order: serializeOrder(await loadOrder(orderId)) };
}

// ───────────── Background job ─────────────

/** Cancels online orders that were never paid and releases their stock. */
export async function expireUnpaidOrders() {
  const cutoff = new Date(Date.now() - env.PAYMENT_TIMEOUT_MINUTES * 60_000);
  const stale = await prisma.order.findMany({
    where: { status: 'PENDING_PAYMENT', createdAt: { lt: cutoff } },
    select: { id: true, razorpayOrderId: true },
    take: 100,
  });
  for (const order of stale) {
    try {
      const paymentId = order.razorpayOrderId ? await findCapturedPayment(order.razorpayOrderId) : null;
      if (order.razorpayOrderId && paymentId) {
        await markOrderPaid(order.razorpayOrderId, paymentId);
      } else {
        await cancelOrder(order.id, { actor: 'SYSTEM', reason: 'Payment not completed' });
      }
    } catch (err) {
      logger.warn({ err, orderId: order.id }, 'expireUnpaidOrders failed for order');
    }
  }
  if (stale.length) logger.info(`⏱  processed ${stale.length} unpaid order(s)`);
}
