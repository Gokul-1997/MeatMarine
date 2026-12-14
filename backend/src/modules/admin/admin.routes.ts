import { Router, type Request } from 'express';
import { OrderStatus, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, forbidden, notFound } from '../../lib/errors';
import { notifyUser } from '../../lib/notify';
import { nowInZone, zonedToUtc } from '../../lib/time';
import { idSchema, paginationSchema } from '../../lib/validators';
import { requireRole } from '../../middleware/auth';
import { creditWallet } from '../wallet/wallet.service';
import {
  cancelOrder,
  orderInclude,
  recordActualWeight,
  serializeOrder,
  updateOrderStatus,
} from '../orders/orders.service';

/**
 * Back-office API for the store team / admin panel.
 * ADMIN sees all stores; STORE_MANAGER is restricted to their own store.
 */
export const adminRouter = Router();
adminRouter.use(requireRole('ADMIN', 'STORE_MANAGER'));

const adminOnly = requireRole('ADMIN');

function scopedStoreId(req: Request, requested?: string) {
  if (req.user!.role === 'STORE_MANAGER') {
    if (!req.user!.storeId) throw forbidden('No store assigned to this account');
    return req.user!.storeId;
  }
  return requested;
}

async function assertOrderInScope(req: Request, orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { storeId: true } });
  if (!order) throw notFound('Order');
  const scoped = scopedStoreId(req);
  if (scoped && order.storeId !== scoped) throw notFound('Order');
}

// ───────────── Dashboard ─────────────

adminRouter.get('/dashboard', async (req, res) => {
  const storeId = scopedStoreId(req, z.object({ storeId: idSchema.optional() }).parse(req.query).storeId);
  const today = nowInZone().date;
  const since = zonedToUtc(today, '00:00');
  const where: Prisma.OrderWhereInput = { createdAt: { gte: since }, ...(storeId ? { storeId } : {}) };

  const [byStatus, openByStatus, revenue, lowStock, pendingAlerts] = await Promise.all([
    prisma.order.groupBy({ by: ['status'], where, _count: { _all: true } }),
    // orders still being handled, whatever day they were placed (a slot order from yesterday counts too)
    prisma.order.groupBy({
      by: ['status'],
      where: { status: { in: ['PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'] }, ...(storeId ? { storeId } : {}) },
      _count: { _all: true },
    }),
    prisma.order.aggregate({
      where: { ...where, status: { notIn: ['CANCELLED', 'PENDING_PAYMENT'] } },
      _sum: { payable: true, walletUsed: true },
      _count: { _all: true },
    }),
    prisma.inventory.findMany({
      where: { quantity: { lte: 3 }, ...(storeId ? { storeId } : {}), variant: { isActive: true } },
      include: { variant: { include: { product: { select: { name: true } } } } },
      take: 50,
    }),
    prisma.stockAlert.count({ where: { notifiedAt: null } }),
  ]);
  res.json({
    date: today,
    orders: revenue._count._all,
    revenue: (revenue._sum.payable ?? 0) + (revenue._sum.walletUsed ?? 0),
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
    openByStatus: Object.fromEntries(openByStatus.map((s) => [s.status, s._count._all])),
    lowStock: lowStock.map((i) => ({
      storeId: i.storeId,
      variantId: i.variantId,
      product: i.variant.product.name,
      variant: i.variant.label,
      quantity: i.quantity,
    })),
    pendingStockAlerts: pendingAlerts,
  });
});

// ───────────── Orders ─────────────

adminRouter.get('/orders', async (req, res) => {
  const q = paginationSchema
    .extend({
      // comma separated, e.g. "PLACED,CONFIRMED"
      status: z
        .string()
        .optional()
        .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined))
        .pipe(z.array(z.enum(OrderStatus)).min(1).optional()),
      storeId: idSchema.optional(),
      slotDate: z.string().optional(),
      search: z.string().trim().optional(),
      // due: the order to handle next comes first (work queue); newest: latest placed first (history)
      sort: z.enum(['due', 'newest']).default('due'),
    })
    .parse(req.query);
  const storeId = scopedStoreId(req, q.storeId);
  const where: Prisma.OrderWhereInput = {
    ...(storeId ? { storeId } : {}),
    ...(q.status ? { status: { in: q.status } } : {}),
    ...(q.slotDate ? { slotDate: q.slotDate } : {}),
    ...(q.search
      ? { OR: [{ orderNumber: { contains: q.search, mode: 'insensitive' } }, { user: { phone: { contains: q.search } } }] }
      : {}),
  };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: { items: true, user: { select: { name: true, phone: true } } },
      orderBy: q.sort === 'newest' ? [{ createdAt: 'desc' }] : [{ expectedBy: 'asc' }, { createdAt: 'asc' }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.order.count({ where }),
  ]);
  res.json({ orders, total, page: q.page });
});

adminRouter.get('/orders/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  await assertOrderInScope(req, id);
  const order = await prisma.order.findUniqueOrThrow({ where: { id }, include: orderInclude });
  const customer = await prisma.user.findUnique({
    where: { id: order.userId },
    select: { id: true, name: true, phone: true, _count: { select: { orders: true } } },
  });
  res.json({ order: serializeOrder(order), customer });
});

adminRouter.patch('/orders/:id/status', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  await assertOrderInScope(req, id);
  const body = z
    .object({
      status: z.enum(['CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
      note: z.string().max(200).optional(),
      refundTo: z.enum(['WALLET', 'SOURCE']).default('SOURCE'),
    })
    .parse(req.body);
  const order =
    body.status === 'CANCELLED'
      ? await cancelOrder(id, { actor: 'ADMIN', reason: body.note ?? 'Cancelled by store', refundTo: body.refundTo })
      : await updateOrderStatus(id, body.status, body.note);
  res.json({ order });
});

adminRouter.patch('/orders/:id/items/:itemId/weight', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  await assertOrderInScope(req, id);
  const { actualWeightG } = z.object({ actualWeightG: z.number().int().positive().max(100_000) }).parse(req.body);
  res.json(await recordActualWeight(id, idSchema.parse(req.params.itemId), actualWeightG));
});

adminRouter.post('/orders/:id/assign', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  await assertOrderInScope(req, id);
  const { deliveryPartnerId } = z.object({ deliveryPartnerId: idSchema }).parse(req.body);
  const partner = await prisma.user.findFirst({ where: { id: deliveryPartnerId, role: 'DELIVERY', isBlocked: false } });
  if (!partner) throw notFound('Delivery partner');
  const current = await prisma.order.findUniqueOrThrow({ where: { id }, select: { storeId: true, status: true } });
  if (partner.storeId && partner.storeId !== current.storeId) throw badRequest('This delivery partner works for another shop');
  if (!['PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'].includes(current.status)) {
    throw badRequest('A delivery partner can only be assigned to an open order');
  }
  const order = await prisma.order.update({ where: { id }, data: { deliveryPartnerId }, include: orderInclude });
  res.json({ order: serializeOrder(order) });
});

// ───────────── Stores & delivery partners ─────────────

adminRouter.get('/stores', async (req, res) => {
  const scoped = scopedStoreId(req);
  const stores = await prisma.store.findMany({
    where: scoped ? { id: scoped } : {},
    select: { id: true, name: true, address: true, city: true, phone: true, deliveryRadiusKm: true, isActive: true },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ stores });
});

adminRouter.get('/delivery-partners', async (req, res) => {
  const scoped = scopedStoreId(req);
  const partners = await prisma.user.findMany({
    where: { role: 'DELIVERY', isBlocked: false, ...(scoped ? { storeId: scoped } : {}) },
    select: { id: true, name: true, phone: true, storeId: true },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ partners });
});

// ───────────── Inventory ─────────────

adminRouter.get('/inventory', async (req, res) => {
  const storeId = scopedStoreId(req, z.object({ storeId: idSchema.optional() }).parse(req.query).storeId);
  if (!storeId) throw badRequest('storeId is required');
  const variants = await prisma.productVariant.findMany({
    where: { isActive: true, product: { isActive: true } },
    include: {
      product: { select: { name: true, localName: true, category: { select: { name: true } } } },
      inventory: { where: { storeId } },
    },
    orderBy: [{ product: { categoryId: 'asc' } }, { product: { name: 'asc' } }, { sortOrder: 'asc' }],
  });
  res.json({
    storeId,
    items: variants.map((v) => ({
      variantId: v.id,
      product: v.product.name,
      localName: v.product.localName,
      category: v.product.category.name,
      variant: v.label,
      price: v.price,
      quantity: v.inventory[0]?.quantity ?? 0,
    })),
  });
});

/** Bulk stock update (e.g. every morning after the catch arrives). Triggers "back in stock" alerts. */
adminRouter.put('/inventory', async (req, res) => {
  const body = z
    .object({
      storeId: idSchema.optional(),
      items: z.array(z.object({ variantId: idSchema, quantity: z.number().int().min(0).max(10_000) })).min(1),
    })
    .parse(req.body);
  const storeId = scopedStoreId(req, body.storeId);
  if (!storeId) throw badRequest('storeId is required');
  const variantIds = [...new Set(body.items.map((i) => i.variantId))];
  const known = await prisma.productVariant.count({ where: { id: { in: variantIds } } });
  if (known !== variantIds.length) throw badRequest('Some products in this list no longer exist. Please refresh the page.');
  if (!(await prisma.store.findUnique({ where: { id: storeId }, select: { id: true } }))) throw notFound('Store');

  const before = await prisma.inventory.findMany({
    where: { storeId, variantId: { in: body.items.map((i) => i.variantId) } },
  });
  const prev = new Map(before.map((b) => [b.variantId, b.quantity]));
  await prisma.$transaction(
    body.items.map((i) =>
      prisma.inventory.upsert({
        where: { storeId_variantId: { storeId, variantId: i.variantId } },
        create: { storeId, variantId: i.variantId, quantity: i.quantity },
        update: { quantity: i.quantity },
      }),
    ),
  );

  const restockedVariantIds = body.items.filter((i) => i.quantity > 0 && (prev.get(i.variantId) ?? 0) === 0).map((i) => i.variantId);
  if (restockedVariantIds.length) {
    const variants = await prisma.productVariant.findMany({
      where: { id: { in: restockedVariantIds } },
      select: { productId: true },
    });
    const alerts = await prisma.stockAlert.findMany({
      where: { storeId, notifiedAt: null, productId: { in: variants.map((v) => v.productId) } },
      include: { product: { select: { name: true, slug: true } } },
    });
    for (const a of alerts) {
      void notifyUser(a.userId, {
        title: 'Back in stock! 🐟',
        body: `${a.product.name} is fresh and available again. Order before it sells out!`,
        data: { type: 'product', slug: a.product.slug },
      });
    }
    if (alerts.length) {
      await prisma.stockAlert.updateMany({ where: { id: { in: alerts.map((a) => a.id) } }, data: { notifiedAt: new Date() } });
    }
  }
  res.json({ ok: true, updated: body.items.length });
});

// ───────────── Catalog management (ADMIN only) ─────────────

const productSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  localName: z.string().optional(),
  description: z.string().min(5),
  kind: z.enum(['FISH', 'SEAFOOD', 'CHICKEN', 'MUTTON', 'EGG', 'READY_TO_COOK', 'DRY_FISH']),
  source: z.enum(['SEA', 'RIVER', 'FARM', 'COUNTRY', 'NA']).default('NA'),
  categoryId: idSchema,
  imageUrls: z.array(z.url()).default([]),
  tags: z.array(z.string().toLowerCase()).default([]),
  isBestseller: z.boolean().default(false),
  isTodaysCatch: z.boolean().default(false),
  catchNote: z.string().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});
const variantSchema = z.object({
  label: z.string().min(1),
  grossWeightG: z.number().int().positive(),
  netWeightG: z.number().int().positive(),
  pieces: z.string().optional(),
  serves: z.number().int().positive().optional(),
  mrp: z.number().int().positive(),
  price: z.number().int().positive(),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});
const cutSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  yieldPercent: z.number().int().min(1).max(100).nullable().optional(),
  extraPrice: z.number().int().min(0).default(0),
  isDefault: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

adminRouter.get('/products', async (_req, res) => {
  const products = await prisma.product.findMany({
    include: { variants: { orderBy: { sortOrder: 'asc' } }, cutOptions: { orderBy: { sortOrder: 'asc' } }, category: true },
    orderBy: [{ categoryId: 'asc' }, { sortOrder: 'asc' }],
  });
  res.json({ products });
});
adminRouter.post('/products', adminOnly, async (req, res) => {
  const body = productSchema
    .extend({ variants: z.array(variantSchema).min(1), cutOptions: z.array(cutSchema).default([]) })
    .parse(req.body);
  const { variants, cutOptions, ...product } = body;
  const created = await prisma.product.create({
    data: { ...product, variants: { create: variants }, cutOptions: { create: cutOptions } },
    include: { variants: true, cutOptions: true },
  });
  res.status(201).json({ product: created });
});
adminRouter.patch('/products/:id', adminOnly, async (req, res) => {
  const product = await prisma.product.update({
    where: { id: idSchema.parse(req.params.id) },
    data: productSchema.partial().parse(req.body),
  });
  res.json({ product });
});
adminRouter.post('/products/:id/variants', adminOnly, async (req, res) => {
  const variant = await prisma.productVariant.create({
    data: { ...variantSchema.parse(req.body), productId: idSchema.parse(req.params.id) },
  });
  res.status(201).json({ variant });
});
adminRouter.patch('/variants/:id', adminOnly, async (req, res) => {
  const variant = await prisma.productVariant.update({
    where: { id: idSchema.parse(req.params.id) },
    data: variantSchema.partial().parse(req.body),
  });
  res.json({ variant });
});
adminRouter.post('/products/:id/cut-options', adminOnly, async (req, res) => {
  const cutOption = await prisma.cutOption.create({
    data: { ...cutSchema.parse(req.body), productId: idSchema.parse(req.params.id) },
  });
  res.status(201).json({ cutOption });
});
adminRouter.patch('/cut-options/:id', adminOnly, async (req, res) => {
  const cutOption = await prisma.cutOption.update({
    where: { id: idSchema.parse(req.params.id) },
    data: cutSchema.partial().parse(req.body),
  });
  res.json({ cutOption });
});

const categorySchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  localName: z.string().optional(),
  imageUrl: z.url().optional(),
  emoji: z.string().max(8).optional(),
  color: z.string().max(9).optional(),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});
adminRouter.post('/categories', adminOnly, async (req, res) => {
  res.status(201).json({ category: await prisma.category.create({ data: categorySchema.parse(req.body) }) });
});
adminRouter.patch('/categories/:id', adminOnly, async (req, res) => {
  const category = await prisma.category.update({
    where: { id: idSchema.parse(req.params.id) },
    data: categorySchema.partial().parse(req.body),
  });
  res.json({ category });
});

// ───────────── Offers & banners (ADMIN only) ─────────────

const couponSchema = z.object({
  code: z.string().regex(/^[A-Z0-9]{3,20}$/),
  title: z.string().min(2),
  description: z.string().min(2),
  discountType: z.enum(['FLAT', 'PERCENT']),
  discountValue: z.number().int().positive(),
  maxDiscount: z.number().int().positive().nullable().optional(),
  minOrderValue: z.number().int().min(0).default(0),
  validFrom: z.coerce.date().optional(),
  validTo: z.coerce.date().nullable().optional(),
  usageLimit: z.number().int().positive().nullable().optional(),
  perUserLimit: z.number().int().positive().default(1),
  firstOrderOnly: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
adminRouter.get('/coupons', adminOnly, async (_req, res) => {
  const coupons = await prisma.coupon.findMany({
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { redemptions: true } } },
  });
  res.json({ coupons });
});
adminRouter.post('/coupons', adminOnly, async (req, res) => {
  res.status(201).json({ coupon: await prisma.coupon.create({ data: couponSchema.parse(req.body) }) });
});
adminRouter.patch('/coupons/:id', adminOnly, async (req, res) => {
  const coupon = await prisma.coupon.update({
    where: { id: idSchema.parse(req.params.id) },
    data: couponSchema.partial().parse(req.body),
  });
  res.json({ coupon });
});

const bannerSchema = z.object({
  title: z.string().min(2),
  subtitle: z.string().optional(),
  imageUrl: z.url().optional(),
  bgColor: z.string().max(9).default('#E4322B'),
  textColor: z.string().max(9).default('#FFFFFF'),
  deeplink: z.string().optional(),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});
adminRouter.get('/banners', adminOnly, async (_req, res) => {
  res.json({ banners: await prisma.banner.findMany({ orderBy: { sortOrder: 'asc' } }) });
});
adminRouter.post('/banners', adminOnly, async (req, res) => {
  res.status(201).json({ banner: await prisma.banner.create({ data: bannerSchema.parse(req.body) }) });
});
adminRouter.patch('/banners/:id', adminOnly, async (req, res) => {
  const banner = await prisma.banner.update({
    where: { id: idSchema.parse(req.params.id) },
    data: bannerSchema.partial().parse(req.body),
  });
  res.json({ banner });
});

// ───────────── Customers ─────────────

adminRouter.get('/customers', adminOnly, async (req, res) => {
  const q = paginationSchema.extend({ search: z.string().trim().optional() }).parse(req.query);
  const where: Prisma.UserWhereInput = {
    role: 'CUSTOMER',
    ...(q.search ? { OR: [{ phone: { contains: q.search } }, { name: { contains: q.search, mode: 'insensitive' } }] } : {}),
  };
  const [customers, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: { id: true, phone: true, name: true, walletBalance: true, isBlocked: true, createdAt: true, _count: { select: { orders: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.user.count({ where }),
  ]);
  res.json({ customers, total, page: q.page });
});

adminRouter.post('/customers/:id/wallet-credit', adminOnly, async (req, res) => {
  const userId = idSchema.parse(req.params.id);
  const { amount, reason } = z
    .object({ amount: z.number().int().positive().max(1_000_000), reason: z.string().min(3).max(120) })
    .parse(req.body);
  await prisma.$transaction((tx) => creditWallet(tx, userId, amount, reason));
  void notifyUser(userId, { title: 'Wallet credited 🎉', body: `₹${amount / 100} added to your Meat Marine wallet. ${reason}` });
  res.json({ ok: true });
});
