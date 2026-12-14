import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { notFound } from '../../lib/errors';
import { idSchema } from '../../lib/validators';
import { optionalAuth, requireAuth } from '../../middleware/auth';
import { listProducts, productInclude, serializeProduct, stockMap } from './catalog.service';

export const catalogRouter = Router();

const storeQuery = z.object({ storeId: idSchema.optional() });

/** Everything the home screen needs in one round trip. */
catalogRouter.get('/home', optionalAuth, async (req, res) => {
  const { storeId } = storeQuery.parse(req.query);
  const now = new Date();

  const [banners, categories, todaysCatch, bestsellers, coupons] = await Promise.all([
    prisma.banner.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
    prisma.category.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
    listProducts({ isTodaysCatch: true }, storeId, 12),
    listProducts({ isBestseller: true }, storeId, 12),
    prisma.coupon.findMany({
      where: { isActive: true, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gte: now } }] },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { code: true, title: true, description: true, minOrderValue: true, firstOrderOnly: true },
    }),
  ]);

  // "Order again" – products from the customer's recent delivered orders
  let orderAgain: Awaited<ReturnType<typeof listProducts>> = [];
  if (req.user) {
    const recent = await prisma.orderItem.findMany({
      where: { order: { userId: req.user.id, status: 'DELIVERED' } },
      orderBy: { order: { createdAt: 'desc' } },
      select: { productId: true },
      take: 30,
    });
    const ids = [...new Set(recent.map((r) => r.productId))].slice(0, 10);
    if (ids.length) {
      const products = await listProducts({ id: { in: ids } }, storeId, 10);
      orderAgain = ids.map((id) => products.find((p) => p.id === id)).filter((p) => !!p);
    }
  }

  res.json({ banners, categories, todaysCatch, bestsellers, orderAgain, coupons });
});

catalogRouter.get('/categories', async (_req, res) => {
  const categories = await prisma.category.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
  res.json({ categories });
});

catalogRouter.get('/categories/:slug/products', async (req, res) => {
  const { storeId } = storeQuery.parse(req.query);
  const category = await prisma.category.findUnique({ where: { slug: String(req.params.slug) } });
  if (!category || !category.isActive) throw notFound('Category');
  const products = await listProducts({ categoryId: category.id }, storeId, 200);
  res.json({ category, products });
});

catalogRouter.get('/products/:slug', async (req, res) => {
  const { storeId } = storeQuery.parse(req.query);
  const product = await prisma.product.findFirst({
    where: { slug: String(req.params.slug), isActive: true, category: { isActive: true } },
    include: productInclude,
  });
  if (!product) throw notFound('Product');
  const stock = await stockMap(storeId, product.variants.map((v) => v.id));
  const related = await listProducts({ categoryId: product.categoryId, id: { not: product.id } }, storeId, 8);
  res.json({ product: serializeProduct(product, stock), related });
});

/** Search by English name, Tamil/local name ("vanjaram", "nethili", "eral") or tag. */
catalogRouter.get('/search', async (req, res) => {
  const { q, storeId } = storeQuery.extend({ q: z.string().trim().min(1).max(60) }).parse(req.query);
  const term = q.toLowerCase();
  const products = await listProducts(
    {
      OR: [
        { name: { contains: term, mode: 'insensitive' } },
        { localName: { contains: term, mode: 'insensitive' } },
        { tags: { has: term } },
        { category: { name: { contains: term, mode: 'insensitive' } } },
        { description: { contains: term, mode: 'insensitive' } },
      ],
    },
    storeId,
    40,
  );
  res.json({ query: q, products });
});

/** "Notify me when back in stock" */
catalogRouter.post('/products/:id/notify-me', requireAuth, async (req, res) => {
  const productId = idSchema.parse(req.params.id);
  const { storeId } = z.object({ storeId: idSchema }).parse(req.body);
  const [product, store] = await Promise.all([
    prisma.product.findFirst({ where: { id: productId, isActive: true }, select: { id: true } }),
    prisma.store.findFirst({ where: { id: storeId, isActive: true }, select: { id: true } }),
  ]);
  if (!product) throw notFound('Product');
  if (!store) throw notFound('Store');
  await prisma.stockAlert.upsert({
    where: { userId_productId_storeId: { userId: req.user!.id, productId, storeId } },
    create: { userId: req.user!.id, productId, storeId },
    update: { notifiedAt: null },
  });
  res.status(201).json({ ok: true, message: "We'll notify you as soon as it's back in stock" });
});
