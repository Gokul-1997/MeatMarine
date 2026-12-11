import type { Coupon } from '@prisma/client';
import { env } from '../../config/env';
import { prisma, type Tx } from '../../lib/prisma';

type Db = typeof prisma | Tx;

export interface CartItemInput {
  variantId: string;
  cutOptionId?: string | null;
  quantity: number;
}

export interface QuoteInput {
  userId?: string;
  storeId: string;
  items: CartItemInput[];
  couponCode?: string | null;
  autoApplyBestCoupon?: boolean;
  useWallet?: boolean;
  deliveryType?: 'EXPRESS' | 'SCHEDULED';
}

export type LineIssue = 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK';

export interface QuoteLine {
  key: string;
  variantId: string;
  cutOptionId: string | null;
  productId: string | null;
  productSlug: string | null;
  productName: string;
  localName: string | null;
  imageUrl: string | null;
  kind: string | null;
  variantLabel: string;
  cutOptionName: string | null;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  lineTotal: number;
  lineMrp: number;
  grossWeightG: number;
  netWeightG: number;
  available: number;
  issue: LineIssue | null;
}

// ───────────── Coupons ─────────────

export async function evaluateCoupon(
  db: Db,
  coupon: Coupon,
  ctx: { userId?: string; itemsTotal: number },
): Promise<{ ok: true; discount: number } | { ok: false; reason: string }> {
  const now = new Date();
  if (!coupon.isActive || coupon.validFrom > now || (coupon.validTo && coupon.validTo < now)) {
    return { ok: false, reason: 'This coupon has expired' };
  }
  if (ctx.itemsTotal < coupon.minOrderValue) {
    return { ok: false, reason: `Add items worth ₹${Math.ceil((coupon.minOrderValue - ctx.itemsTotal) / 100)} more to use this coupon` };
  }
  if (coupon.usageLimit !== null) {
    const used = await db.couponRedemption.count({ where: { couponId: coupon.id } });
    if (used >= coupon.usageLimit) return { ok: false, reason: 'This coupon is no longer available' };
  }
  if (ctx.userId) {
    const usedByUser = await db.couponRedemption.count({ where: { couponId: coupon.id, userId: ctx.userId } });
    if (usedByUser >= coupon.perUserLimit) return { ok: false, reason: 'You have already used this coupon' };
    if (coupon.firstOrderOnly) {
      const orders = await db.order.count({
        where: { userId: ctx.userId, status: { notIn: ['CANCELLED', 'PENDING_PAYMENT'] } },
      });
      if (orders > 0) return { ok: false, reason: 'This coupon is valid only on your first order' };
    }
  }
  const raw =
    coupon.discountType === 'FLAT'
      ? coupon.discountValue
      : Math.floor((ctx.itemsTotal * coupon.discountValue) / 100 / 100) * 100; // whole rupees
  const capped = coupon.maxDiscount !== null ? Math.min(raw, coupon.maxDiscount) : raw;
  return { ok: true, discount: Math.min(capped, ctx.itemsTotal) };
}

async function findBestCoupon(db: Db, ctx: { userId?: string; itemsTotal: number }) {
  const now = new Date();
  const coupons = await db.coupon.findMany({
    where: { isActive: true, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gte: now } }] },
    take: 30,
  });
  let best: { coupon: Coupon; discount: number } | null = null;
  for (const coupon of coupons) {
    const result = await evaluateCoupon(db, coupon, ctx);
    if (result.ok && (!best || result.discount > best.discount)) best = { coupon, discount: result.discount };
  }
  return best;
}

// ───────────── Quote ─────────────

/**
 * Server-side source of truth for cart pricing. The app keeps the cart locally (so guests can shop),
 * and asks the server for a quote whenever the cart changes. Orders are always re-priced here.
 */
export async function quoteCart(input: QuoteInput, db: Db = prisma) {
  const variantIds = [...new Set(input.items.map((i) => i.variantId))];
  const [variants, inventory, user] = await Promise.all([
    db.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: { product: { include: { cutOptions: { where: { isActive: true } } } } },
    }),
    db.inventory.findMany({ where: { storeId: input.storeId, variantId: { in: variantIds } } }),
    input.userId ? db.user.findUnique({ where: { id: input.userId }, select: { walletBalance: true } }) : null,
  ]);
  const variantMap = new Map(variants.map((v) => [v.id, v]));
  const stock = new Map(inventory.map((i) => [i.variantId, i.quantity]));

  // Total requested per variant (the same fish can be in the cart twice with different cuts)
  const requested = new Map<string, number>();
  for (const item of input.items) requested.set(item.variantId, (requested.get(item.variantId) ?? 0) + item.quantity);

  const lines: QuoteLine[] = input.items.map((item) => {
    const v = variantMap.get(item.variantId);
    const key = `${item.variantId}:${item.cutOptionId ?? ''}`;
    if (!v || !v.isActive || !v.product.isActive) {
      return {
        key, variantId: item.variantId, cutOptionId: item.cutOptionId ?? null, productId: v?.productId ?? null,
        productSlug: v?.product.slug ?? null, productName: v?.product.name ?? 'Unavailable item', localName: null,
        imageUrl: null, kind: null, variantLabel: v?.label ?? '', cutOptionName: null, quantity: item.quantity,
        unitPrice: 0, unitMrp: 0, lineTotal: 0, lineMrp: 0, grossWeightG: 0, netWeightG: 0, available: 0,
        issue: 'UNAVAILABLE',
      };
    }
    const cuts = v.product.cutOptions;
    const cut =
      cuts.find((c) => c.id === item.cutOptionId) ?? (cuts.length ? (cuts.find((c) => c.isDefault) ?? cuts[0]) : null);
    const unitPrice = v.price + (cut?.extraPrice ?? 0);
    const unitMrp = v.mrp + (cut?.extraPrice ?? 0);
    const netWeightG = cut?.yieldPercent ? Math.round((v.grossWeightG * cut.yieldPercent) / 100) : v.netWeightG;
    const available = stock.get(v.id) ?? 0;
    const totalRequested = requested.get(v.id) ?? item.quantity;
    const issue: LineIssue | null =
      available <= 0 ? 'OUT_OF_STOCK' : totalRequested > available ? 'INSUFFICIENT_STOCK' : null;

    return {
      key: `${v.id}:${cut?.id ?? ''}`,
      variantId: v.id,
      cutOptionId: cut?.id ?? null,
      productId: v.productId,
      productSlug: v.product.slug,
      productName: v.product.name,
      localName: v.product.localName,
      imageUrl: v.product.imageUrls[0] ?? null,
      kind: v.product.kind,
      variantLabel: v.label,
      cutOptionName: cut?.name ?? null,
      quantity: item.quantity,
      unitPrice,
      unitMrp,
      lineTotal: unitPrice * item.quantity,
      lineMrp: unitMrp * item.quantity,
      grossWeightG: v.grossWeightG,
      netWeightG,
      available,
      issue,
    };
  });

  const priced = lines.filter((l) => l.issue !== 'UNAVAILABLE' && l.issue !== 'OUT_OF_STOCK');
  const itemsTotal = priced.reduce((s, l) => s + l.lineTotal, 0);
  const itemsMrpTotal = priced.reduce((s, l) => s + l.lineMrp, 0);

  // Coupon: explicit code wins; otherwise optionally auto-apply the best available offer
  let coupon: { code: string; title: string; valid: boolean; discount: number; message: string; autoApplied: boolean } | null =
    null;
  const best = itemsTotal > 0 ? await findBestCoupon(db, { userId: input.userId, itemsTotal }) : null;
  if (input.couponCode) {
    const code = input.couponCode.trim().toUpperCase();
    const found = await db.coupon.findUnique({ where: { code } });
    if (!found) {
      coupon = { code, title: '', valid: false, discount: 0, message: 'Invalid coupon code', autoApplied: false };
    } else {
      const result = await evaluateCoupon(db, found, { userId: input.userId, itemsTotal });
      coupon = result.ok
        ? { code, title: found.title, valid: true, discount: result.discount, message: `You saved ₹${result.discount / 100} with ${code}`, autoApplied: false }
        : { code, title: found.title, valid: false, discount: 0, message: result.reason, autoApplied: false };
    }
  } else if (input.autoApplyBestCoupon && best) {
    coupon = {
      code: best.coupon.code,
      title: best.coupon.title,
      valid: true,
      discount: best.discount,
      message: `Best offer applied! You saved ₹${best.discount / 100}`,
      autoApplied: true,
    };
  }
  const couponDiscount = coupon?.valid ? coupon.discount : 0;

  const baseDeliveryFee = itemsTotal === 0 || itemsTotal >= env.FREE_DELIVERY_ABOVE ? 0 : env.DELIVERY_FEE;
  const expressFee = input.deliveryType === 'EXPRESS' ? env.EXPRESS_FEE : 0;
  const deliveryFee = baseDeliveryFee + expressFee;

  const beforeWallet = Math.max(0, itemsTotal - couponDiscount + deliveryFee);
  const walletBalance = user?.walletBalance ?? 0;
  const walletUsed = input.useWallet ? Math.min(walletBalance, beforeWallet) : 0;
  const payable = beforeWallet - walletUsed;

  const issues: string[] = [];
  if (lines.some((l) => l.issue)) issues.push('Some items are unavailable or low in stock. Please update your cart.');
  const minOrderMet = itemsTotal >= env.MIN_ORDER_VALUE;
  if (!minOrderMet && itemsTotal > 0) issues.push(`Minimum order value is ₹${env.MIN_ORDER_VALUE / 100}`);
  if (lines.length === 0 || itemsTotal === 0) issues.push('Your cart is empty');

  return {
    storeId: input.storeId,
    lines,
    summary: {
      itemsMrpTotal,
      itemsTotal,
      productSavings: itemsMrpTotal - itemsTotal,
      couponDiscount,
      baseDeliveryFee,
      expressFee,
      deliveryFee,
      walletBalance,
      walletUsed,
      payable,
      totalSavings: itemsMrpTotal - itemsTotal + couponDiscount + (itemsTotal > 0 && baseDeliveryFee === 0 ? env.DELIVERY_FEE : 0),
    },
    coupon,
    bestCoupon:
      best && best.coupon.code !== coupon?.code
        ? { code: best.coupon.code, title: best.coupon.title, discount: best.discount }
        : null,
    freeDelivery: {
      threshold: env.FREE_DELIVERY_ABOVE,
      remaining: Math.max(0, env.FREE_DELIVERY_ABOVE - itemsTotal),
    },
    fees: { delivery: env.DELIVERY_FEE, express: env.EXPRESS_FEE },
    minOrder: { value: env.MIN_ORDER_VALUE, met: minOrderMet },
    canCheckout: issues.length === 0,
    issues,
  };
}

export type Quote = Awaited<ReturnType<typeof quoteCart>>;
