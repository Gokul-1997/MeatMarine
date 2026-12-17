import express, { Router, type Request } from 'express';
import { OrderStatus, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { notifyUser } from '../../lib/notify';
import { addDays, nowInZone, zonedToUtc } from '../../lib/time';
import { idSchema, paginationSchema, patchSchema, slugify } from '../../lib/validators';
import { MEDIA_MAX_BYTES, MEDIA_UPLOAD_TYPES, mediaPath, normalizeImageRef, normalizeImageRefs, saveMedia } from '../media/media.service';
import { absoluteMediaUrl, imageRefSchema } from '../media/media.routes';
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
  const shop = storeId ? { storeId } : {};
  const where: Prisma.OrderWhereInput = { createdAt: { gte: since }, ...shop };
  // sales count every order except cancelled ones and online payments that never went through
  const counted: Prisma.OrderWhereInput = { ...shop, status: { notIn: ['CANCELLED', 'PENDING_PAYMENT'] } };
  const TREND_DAYS = 14;
  const trendFrom = addDays(today, -(TREND_DAYS - 1));

  const [byStatus, openByStatus, revenue, lowStock, pendingAlerts, recent, top] = await Promise.all([
    prisma.order.groupBy({ by: ['status'], where, _count: { _all: true } }),
    // orders still being handled, whatever day they were placed (a slot order from yesterday counts too)
    prisma.order.groupBy({
      by: ['status'],
      where: { status: { in: ['PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'] }, ...shop },
      _count: { _all: true },
    }),
    prisma.order.aggregate({
      where: { ...where, status: { notIn: ['CANCELLED', 'PENDING_PAYMENT'] } },
      _sum: { payable: true, walletUsed: true },
      _count: { _all: true },
    }),
    prisma.inventory.findMany({
      where: { quantity: { lte: 3 }, ...shop, variant: { isActive: true, product: { isActive: true } } },
      include: { variant: { include: { product: { select: { id: true, name: true, slug: true, kind: true, imageUrls: true } } } } },
      orderBy: [{ quantity: 'asc' }],
      take: 50,
    }),
    prisma.stockAlert.count({ where: { notifiedAt: null, ...shop } }),
    prisma.order.findMany({
      where: { ...counted, createdAt: { gte: zonedToUtc(trendFrom, '00:00') } },
      select: { createdAt: true, payable: true, walletUsed: true },
    }),
    prisma.orderItem.groupBy({
      by: ['productId'],
      where: { order: { ...counted, createdAt: { gte: zonedToUtc(addDays(today, -6), '00:00') } } },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: 'desc' } },
      take: 5,
    }),
  ]);

  // sales per shop day for the chart, oldest first, today last
  const trend = Array.from({ length: TREND_DAYS }, (_, i) => ({ date: addDays(trendFrom, i), orders: 0, revenue: 0 }));
  const byDay = new Map(trend.map((d) => [d.date, d]));
  for (const o of recent) {
    const day = byDay.get(nowInZone(o.createdAt).date);
    if (!day) continue;
    day.orders += 1;
    day.revenue += o.payable + o.walletUsed;
  }
  const products = top.length
    ? await prisma.product.findMany({
        where: { id: { in: top.map((t) => t.productId) } },
        select: { id: true, name: true, localName: true, slug: true, kind: true, imageUrls: true },
      })
    : [];

  res.json({
    date: today,
    orders: revenue._count._all,
    revenue: (revenue._sum.payable ?? 0) + (revenue._sum.walletUsed ?? 0),
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
    openByStatus: Object.fromEntries(openByStatus.map((s) => [s.status, s._count._all])),
    lowStock: lowStock.map((i) => ({
      storeId: i.storeId,
      variantId: i.variantId,
      productId: i.variant.product.id,
      product: i.variant.product.name,
      slug: i.variant.product.slug,
      kind: i.variant.product.kind,
      imageUrl: i.variant.product.imageUrls[0] ?? null,
      variant: i.variant.label,
      quantity: i.quantity,
    })),
    pendingStockAlerts: pendingAlerts,
    trend,
    // best sellers of the last 7 days, by sales
    topProducts: top.flatMap((t) => {
      const p = products.find((x) => x.id === t.productId);
      if (!p) return [];
      return [{ productId: p.id, name: p.name, localName: p.localName, slug: p.slug, kind: p.kind, imageUrl: p.imageUrls[0] ?? null, quantity: t._sum.quantity ?? 0, revenue: t._sum.lineTotal ?? 0 }];
    }),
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
      product: { select: { id: true, slug: true, kind: true, imageUrls: true, name: true, localName: true, category: { select: { name: true } } } },
      inventory: { where: { storeId } },
    },
    orderBy: [{ product: { category: { sortOrder: 'asc' } } }, { product: { sortOrder: 'asc' } }, { product: { name: 'asc' } }, { sortOrder: 'asc' }],
  });
  res.json({
    storeId,
    items: variants.map((v) => ({
      variantId: v.id,
      productId: v.product.id,
      slug: v.product.slug,
      kind: v.product.kind,
      imageUrl: v.product.imageUrls[0] ?? null,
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

// ───────────── Photos (ADMIN only) ─────────────

/**
 * Upload one photo: the raw JPG/PNG/WebP bytes as the body (Content-Type image/…), at most 2 MB. Returns the path
 * to save on a product, category or banner. The admin panel crops and shrinks photos before sending them.
 */
adminRouter.post('/media', adminOnly, express.raw({ type: MEDIA_UPLOAD_TYPES, limit: MEDIA_MAX_BYTES }), async (req, res) => {
  if (!Buffer.isBuffer(req.body)) throw new AppError(415, 'UNSUPPORTED_IMAGE', 'Upload a JPG, PNG or WebP photo.');
  const media = await saveMedia(req.body, req.user!.id);
  const path = mediaPath(media);
  res.status(201).json({ media: { ...media, path, url: absoluteMediaUrl(req, path) } });
});

// ───────────── Catalog management (ADMIN only) ─────────────

const MAX_PHOTOS = 8;

const productSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/, 'Use small letters, numbers and dashes').max(80),
  name: z.string().trim().min(2).max(80),
  localName: z.string().trim().max(60).nullable().optional(),
  description: z.string().trim().min(5).max(1000),
  kind: z.enum(['FISH', 'SEAFOOD', 'CHICKEN', 'MUTTON', 'EGG', 'READY_TO_COOK', 'DRY_FISH']),
  source: z.enum(['SEA', 'RIVER', 'FARM', 'COUNTRY', 'NA']).default('NA'),
  categoryId: idSchema,
  imageUrls: z.array(imageRefSchema).max(MAX_PHOTOS, `At most ${MAX_PHOTOS} photos`).default([]),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(20).default([]),
  isBestseller: z.boolean().default(false),
  isTodaysCatch: z.boolean().default(false),
  catchNote: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
});
const variantSchema = z.object({
  label: z.string().trim().min(1).max(40),
  grossWeightG: z.number().int().positive().max(100_000),
  netWeightG: z.number().int().positive().max(100_000),
  pieces: z.string().trim().max(40).nullable().optional(),
  serves: z.number().int().positive().max(100).nullable().optional(),
  mrp: z.number().int().positive().max(10_000_000),
  price: z.number().int().positive().max(10_000_000),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});
const cutSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).nullable().optional(),
  yieldPercent: z.number().int().min(1).max(100).nullable().optional(),
  extraPrice: z.number().int().min(0).max(1_000_000).default(0),
  isDefault: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});
type VariantInput = Pick<z.infer<typeof variantSchema>, 'label' | 'grossWeightG' | 'netWeightG' | 'mrp' | 'price'> & { isActive?: boolean };
type CutInput = Pick<z.infer<typeof cutSchema>, 'name'> & { isDefault?: boolean; isActive?: boolean };

/** Rules the app relies on: price not above MRP, cleaned weight not above the bought weight, names that tell sizes apart. */
function checkVariants(variants: VariantInput[], productVisible: boolean) {
  const seen = new Set<string>();
  for (const v of variants) {
    const name = `“${v.label}”`;
    if (v.price > v.mrp) throw badRequest(`${name}: the selling price is more than the MRP.`, { label: v.label }, 'PRICE_ABOVE_MRP');
    if (v.netWeightG > v.grossWeightG) {
      throw badRequest(`${name}: the weight after cleaning is more than the weight before cleaning.`, { label: v.label }, 'NET_ABOVE_GROSS');
    }
    const key = v.label.trim().toLowerCase();
    if (seen.has(key)) throw badRequest(`Two sizes are called ${name}. Give each size its own name.`, { label: v.label }, 'DUPLICATE_SIZE');
    seen.add(key);
  }
  if (productVisible && !variants.some((v) => v.isActive !== false)) {
    throw badRequest('Keep at least one size switched on, or hide the product.', undefined, 'NO_ACTIVE_SIZE');
  }
}

function checkCuts(cuts: CutInput[]) {
  const seen = new Set<string>();
  for (const c of cuts) {
    const key = c.name.trim().toLowerCase();
    if (seen.has(key)) throw badRequest(`Two cutting styles are called “${c.name}”.`, { name: c.name }, 'DUPLICATE_CUT');
    seen.add(key);
  }
  if (cuts.filter((c) => c.isDefault && c.isActive !== false).length > 1) {
    throw badRequest('Only one cutting style can be the default.', undefined, 'TWO_DEFAULT_CUTS');
  }
}

/** A free web name for a new product or category: "seer-fish", then "seer-fish-2", … */
async function freeSlug(model: 'product' | 'category', name: string) {
  const base = slugify(name, model);
  const where = { slug: { startsWith: base } };
  const rows = model === 'product' ? await prisma.product.findMany({ where, select: { slug: true } }) : await prisma.category.findMany({ where, select: { slug: true } });
  const taken = new Set(rows.map((r) => r.slug));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

const adminProductInclude = {
  variants: { orderBy: { sortOrder: 'asc' } },
  cutOptions: { orderBy: { sortOrder: 'asc' } },
  category: true,
} satisfies Prisma.ProductInclude;
type AdminProduct = Prisma.ProductGetPayload<{ include: typeof adminProductInclude }>;

/** Adds the packs in stock at one shop to every size (null when no shop is given). */
async function withStock<T extends AdminProduct>(products: T[], storeId: string | undefined) {
  const variantIds = products.flatMap((p) => p.variants.map((v) => v.id));
  const rows = storeId && variantIds.length ? await prisma.inventory.findMany({ where: { storeId, variantId: { in: variantIds } }, select: { variantId: true, quantity: true } }) : [];
  const stock = new Map(rows.map((r) => [r.variantId, r.quantity]));
  return products.map((p) => ({ ...p, variants: p.variants.map((v) => ({ ...v, stock: storeId ? (stock.get(v.id) ?? 0) : null })) }));
}

const productListQuery = z.object({ storeId: idSchema.optional() });

adminRouter.get('/products', async (req, res) => {
  const storeId = scopedStoreId(req, productListQuery.parse(req.query).storeId);
  const products = await prisma.product.findMany({
    include: adminProductInclude,
    orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
  });
  res.json({ products: await withStock(products, storeId) });
});

adminRouter.get('/products/:id', async (req, res) => {
  const storeId = scopedStoreId(req, productListQuery.parse(req.query).storeId);
  const product = await prisma.product.findUnique({ where: { id: idSchema.parse(req.params.id) }, include: adminProductInclude });
  if (!product) throw notFound('Product');
  res.json({ product: (await withStock([product], storeId))[0] });
});

adminRouter.post('/products', adminOnly, async (req, res) => {
  const body = productSchema
    .extend({
      slug: productSchema.shape.slug.optional(),
      variants: z.array(variantSchema).min(1, 'Add at least one size').max(20),
      cutOptions: z.array(cutSchema).max(20).default([]),
    })
    .parse(req.body);
  const { variants, cutOptions, slug, imageUrls, ...product } = body;
  checkVariants(variants, product.isActive);
  checkCuts(cutOptions);
  const created = await prisma.product.create({
    data: {
      ...product,
      slug: slug ?? (await freeSlug('product', product.name)),
      imageUrls: await normalizeImageRefs(imageUrls),
      variants: { create: variants.map((v, i) => ({ ...v, sortOrder: v.sortOrder || i })) },
      cutOptions: { create: cutOptions.map((c, i) => ({ ...c, sortOrder: c.sortOrder || i })) },
    },
    include: adminProductInclude,
  });
  res.status(201).json({ product: created });
});

const productUpdateSchema = patchSchema(productSchema);

adminRouter.patch('/products/:id', adminOnly, async (req, res) => {
  const { imageUrls, ...data } = productUpdateSchema.parse(req.body);
  const product = await prisma.product.update({
    where: { id: idSchema.parse(req.params.id) },
    data: { ...data, ...(imageUrls ? { imageUrls: await normalizeImageRefs(imageUrls) } : {}) },
  });
  res.json({ product });
});

const productSaveSchema = productSchema.omit({ slug: true }).extend({
  variants: z.array(variantSchema.extend({ id: idSchema.optional() })).min(1, 'Add at least one size').max(20),
  cutOptions: z.array(cutSchema.extend({ id: idSchema.optional() })).max(20).default([]),
});

/**
 * Saves the whole product page of the admin panel in one go: details, photos, sizes and cutting styles.
 * Sizes and styles with an id are updated, the others are added; the list order becomes the order in the app.
 * Nothing is deleted (old orders point at sizes): a size or style is hidden with isActive false.
 */
adminRouter.put('/products/:id', adminOnly, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const storeId = scopedStoreId(req, productListQuery.parse(req.query).storeId);
  const body = productSaveSchema.parse(req.body);
  const current = await prisma.product.findUnique({
    where: { id },
    select: { variants: { select: { id: true } }, cutOptions: { select: { id: true } } },
  });
  if (!current) throw notFound('Product');
  const variantIds = new Set(current.variants.map((v) => v.id));
  const cutIds = new Set(current.cutOptions.map((c) => c.id));
  if (body.variants.some((v) => v.id && !variantIds.has(v.id)) || body.cutOptions.some((c) => c.id && !cutIds.has(c.id))) {
    throw badRequest('This product was changed somewhere else. Reload the page and try again.', undefined, 'STALE_PRODUCT');
  }
  checkVariants(body.variants, body.isActive);
  checkCuts(body.cutOptions);
  const { variants, cutOptions, imageUrls, ...fields } = body;
  const images = await normalizeImageRefs(imageUrls);

  const saved = await prisma.$transaction(async (tx) => {
    await tx.product.update({ where: { id }, data: { ...fields, imageUrls: images } });
    for (const [i, { id: variantId, ...v }] of variants.entries()) {
      const data = { ...v, sortOrder: i };
      if (variantId) await tx.productVariant.update({ where: { id: variantId }, data });
      else await tx.productVariant.create({ data: { ...data, productId: id } });
    }
    for (const [i, { id: cutId, ...c }] of cutOptions.entries()) {
      const data = { ...c, sortOrder: i };
      if (cutId) await tx.cutOption.update({ where: { id: cutId }, data });
      else await tx.cutOption.create({ data: { ...data, productId: id } });
    }
    return tx.product.findUniqueOrThrow({ where: { id }, include: adminProductInclude });
  });
  res.json({ product: (await withStock([saved], storeId))[0] });
});

adminRouter.post('/products/:id/variants', adminOnly, async (req, res) => {
  const body = variantSchema.parse(req.body);
  checkVariants([body], false);
  const variant = await prisma.productVariant.create({ data: { ...body, productId: idSchema.parse(req.params.id) } });
  res.status(201).json({ variant });
});

const variantUpdateSchema = patchSchema(variantSchema);

adminRouter.patch('/variants/:id', adminOnly, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const data = variantUpdateSchema.parse(req.body);
  const existing = await prisma.productVariant.findUnique({ where: { id } });
  if (!existing) throw notFound('Size');
  checkVariants([{ ...existing, ...data }], false);
  res.json({ variant: await prisma.productVariant.update({ where: { id }, data }) });
});

adminRouter.post('/products/:id/cut-options', adminOnly, async (req, res) => {
  const cutOption = await prisma.cutOption.create({
    data: { ...cutSchema.parse(req.body), productId: idSchema.parse(req.params.id) },
  });
  res.status(201).json({ cutOption });
});

const cutUpdateSchema = patchSchema(cutSchema);

adminRouter.patch('/cut-options/:id', adminOnly, async (req, res) => {
  const cutOption = await prisma.cutOption.update({
    where: { id: idSchema.parse(req.params.id) },
    data: cutUpdateSchema.parse(req.body),
  });
  res.json({ cutOption });
});

// ───────────── Categories (ADMIN only, except the list) ─────────────

const categorySchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/, 'Use small letters, numbers and dashes').max(60),
  name: z.string().trim().min(2).max(40),
  localName: z.string().trim().max(40).nullable().optional(),
  imageUrl: imageRefSchema.nullable().optional(),
  emoji: z.string().max(8).nullable().optional(),
  color: z.string().max(9).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
  isActive: z.boolean().default(true),
});
const categoryUpdateSchema = patchSchema(categorySchema);
const orderSchema = z.object({ ids: z.array(idSchema).min(1).max(500) });

adminRouter.get('/categories', async (_req, res) => {
  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { products: true } } },
  });
  res.json({ categories });
});

adminRouter.post('/categories', adminOnly, async (req, res) => {
  const { slug, imageUrl, ...body } = categorySchema.extend({ slug: categorySchema.shape.slug.optional() }).parse(req.body);
  const last = await prisma.category.aggregate({ _max: { sortOrder: true } });
  const category = await prisma.category.create({
    data: {
      ...body,
      slug: slug ?? (await freeSlug('category', body.name)),
      imageUrl: await normalizeImageRef(imageUrl),
      sortOrder: body.sortOrder || (last._max.sortOrder ?? 0) + 1,
    },
  });
  res.status(201).json({ category });
});

/** New order of all categories in the app: ids from first to last. */
adminRouter.put('/categories/order', adminOnly, async (req, res) => {
  const { ids } = orderSchema.parse(req.body);
  if ((await prisma.category.count({ where: { id: { in: ids } } })) !== new Set(ids).size) throw badRequest('Some categories no longer exist. Please refresh the page.');
  await prisma.$transaction(ids.map((id, i) => prisma.category.update({ where: { id }, data: { sortOrder: i + 1 } })));
  res.json({ ok: true });
});

adminRouter.patch('/categories/:id', adminOnly, async (req, res) => {
  const { imageUrl, ...data } = categoryUpdateSchema.parse(req.body);
  const category = await prisma.category.update({
    where: { id: idSchema.parse(req.params.id) },
    data: { ...data, ...(imageUrl !== undefined ? { imageUrl: await normalizeImageRef(imageUrl) } : {}) },
  });
  res.json({ category });
});

/** Only an empty category can be deleted; hide it instead while it still has products. */
adminRouter.delete('/categories/:id', adminOnly, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const category = await prisma.category.findUnique({ where: { id }, include: { _count: { select: { products: true } } } });
  if (!category) throw notFound('Category');
  if (category._count.products > 0) {
    throw conflict(`“${category.name}” still has ${category._count.products} product${category._count.products === 1 ? '' : 's'}. Move them to another category first, or hide the category instead.`, { products: category._count.products });
  }
  await prisma.category.delete({ where: { id } });
  res.json({ ok: true });
});

// ───────────── Offers & banners (ADMIN only) ─────────────

const couponSchema = z.object({
  code: z.string().regex(/^[A-Z0-9]{3,20}$/),
  title: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(200),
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
const couponUpdateSchema = patchSchema(couponSchema);

function checkCoupon(c: { discountType?: string; discountValue?: number }) {
  if (c.discountType === 'PERCENT' && (c.discountValue ?? 0) > 100) throw badRequest('A percent discount can be at most 100%.', undefined, 'PERCENT_TOO_HIGH');
}

adminRouter.get('/coupons', adminOnly, async (_req, res) => {
  const coupons = await prisma.coupon.findMany({
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { redemptions: true } } },
  });
  res.json({ coupons });
});
adminRouter.post('/coupons', adminOnly, async (req, res) => {
  const body = couponSchema.parse(req.body);
  checkCoupon(body);
  res.status(201).json({ coupon: await prisma.coupon.create({ data: body }) });
});
adminRouter.patch('/coupons/:id', adminOnly, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const data = couponUpdateSchema.parse(req.body);
  const existing = await prisma.coupon.findUnique({ where: { id }, select: { discountType: true, discountValue: true } });
  if (!existing) throw notFound('Coupon');
  checkCoupon({ ...existing, ...data });
  res.json({ coupon: await prisma.coupon.update({ where: { id }, data }) });
});

const bannerSchema = z.object({
  title: z.string().trim().min(2).max(60),
  subtitle: z.string().trim().max(80).nullable().optional(),
  imageUrl: imageRefSchema.nullable().optional(),
  bgColor: z.string().max(9).default('#E4322B'),
  textColor: z.string().max(9).default('#FFFFFF'),
  deeplink: z.string().trim().max(120).nullable().optional(),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});
const bannerUpdateSchema = patchSchema(bannerSchema);

adminRouter.get('/banners', adminOnly, async (_req, res) => {
  res.json({ banners: await prisma.banner.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }) });
});
adminRouter.post('/banners', adminOnly, async (req, res) => {
  const { imageUrl, ...body } = bannerSchema.parse(req.body);
  const banner = await prisma.banner.create({ data: { ...body, imageUrl: await normalizeImageRef(imageUrl) } });
  res.status(201).json({ banner });
});
/** New order of all banners on the home screen: ids from first to last. */
adminRouter.put('/banners/order', adminOnly, async (req, res) => {
  const { ids } = orderSchema.parse(req.body);
  if ((await prisma.banner.count({ where: { id: { in: ids } } })) !== new Set(ids).size) throw badRequest('Some banners no longer exist. Please refresh the page.');
  await prisma.$transaction(ids.map((id, i) => prisma.banner.update({ where: { id }, data: { sortOrder: i + 1 } })));
  res.json({ ok: true });
});
adminRouter.patch('/banners/:id', adminOnly, async (req, res) => {
  const { imageUrl, ...data } = bannerUpdateSchema.parse(req.body);
  const banner = await prisma.banner.update({
    where: { id: idSchema.parse(req.params.id) },
    data: { ...data, ...(imageUrl !== undefined ? { imageUrl: await normalizeImageRef(imageUrl) } : {}) },
  });
  res.json({ banner });
});
adminRouter.delete('/banners/:id', adminOnly, async (req, res) => {
  await prisma.banner.delete({ where: { id: idSchema.parse(req.params.id) } });
  res.json({ ok: true });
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
