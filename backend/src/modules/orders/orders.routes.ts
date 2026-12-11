import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { cartItemsSchema, idSchema, paginationSchema } from '../../lib/validators';
import { requireAuth } from '../../middleware/auth';
import {
  cancelOrder,
  getOrderForUser,
  placeOrder,
  retryPayment,
  STATUS_COPY,
} from './orders.service';

export const ordersRouter = Router();
ordersRouter.use(requireAuth);

ordersRouter.post('/', async (req, res) => {
  const body = z
    .object({
      storeId: idSchema,
      addressId: idSchema,
      items: cartItemsSchema,
      couponCode: z.string().trim().max(30).nullish(),
      useWallet: z.boolean().default(true),
      deliveryType: z.enum(['EXPRESS', 'SCHEDULED']),
      slotDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
      slotStart: z.string().regex(/^\d{2}:\d{2}$/).nullish(),
      paymentMethod: z.enum(['RAZORPAY', 'COD']),
      instructions: z.string().max(300).nullish(),
      expectedPayable: z.number().int().nonnegative().optional(),
    })
    .parse(req.body);
  res.status(201).json(await placeOrder(req.user!.id, body));
});

ordersRouter.get('/', async (req, res) => {
  const { page, limit } = paginationSchema.parse(req.query);
  const where = { userId: req.user!.id };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        items: {
          select: {
            productName: true,
            quantity: true,
            variantLabel: true,
            imageUrl: true,
            variant: { select: { product: { select: { slug: true, kind: true } } } },
          },
        },
        review: { select: { rating: true } },
      },
    }),
    prisma.order.count({ where }),
  ]);
  res.json({
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      statusLabel: STATUS_COPY[o.status].title,
      createdAt: o.createdAt,
      expectedBy: o.expectedBy,
      deliveredAt: o.deliveredAt,
      payable: o.payable,
      total: o.payable + o.walletUsed,
      itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
      itemsPreview: o.items.map((i) => `${i.productName} × ${i.quantity}`).join(', '),
      imageUrl: o.items[0]?.imageUrl ?? null,
      // small product pictures for the order list (first few items)
      thumbs: o.items.slice(0, 4).map((i) => ({ slug: i.variant.product.slug, kind: i.variant.product.kind, imageUrl: i.imageUrl })),
      rating: o.review?.rating ?? null,
    })),
    page,
    total,
    hasMore: page * limit < total,
  });
});

ordersRouter.get('/:id', async (req, res) => {
  res.json({ order: await getOrderForUser(idSchema.parse(req.params.id), req.user!.id) });
});

ordersRouter.post('/:id/cancel', async (req, res) => {
  const body = z
    .object({
      reason: z.string().trim().min(2).max(200).default('Cancelled by customer'),
      refundTo: z.enum(['WALLET', 'SOURCE']).default('WALLET'),
    })
    .parse(req.body ?? {});
  const order = await cancelOrder(idSchema.parse(req.params.id), {
    actor: 'CUSTOMER',
    userId: req.user!.id,
    reason: body.reason,
    refundTo: body.refundTo,
  });
  res.json({ order });
});

ordersRouter.post('/:id/pay', async (req, res) => {
  res.json(await retryPayment(idSchema.parse(req.params.id), req.user!.id));
});

ordersRouter.post('/:id/review', async (req, res) => {
  const orderId = idSchema.parse(req.params.id);
  const body = z
    .object({
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().max(500).optional(),
      tags: z.array(z.string().max(30)).max(8).default([]),
    })
    .parse(req.body);
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: req.user!.id },
    include: { review: true, items: { select: { productId: true } } },
  });
  if (!order) throw notFound('Order');
  if (order.status !== 'DELIVERED') throw badRequest('You can rate an order once it is delivered');
  if (order.review) throw conflict('You have already rated this order');

  const productIds = [...new Set(order.items.map((i) => i.productId))];
  const review = await prisma.$transaction(async (tx) => {
    const created = await tx.review.create({ data: { orderId, userId: req.user!.id, ...body } });
    for (const id of productIds) {
      const p = await tx.product.findUnique({ where: { id }, select: { ratingAvg: true, ratingCount: true } });
      if (!p) continue;
      const count = p.ratingCount + 1;
      await tx.product.update({
        where: { id },
        data: { ratingCount: count, ratingAvg: (p.ratingAvg * p.ratingCount + body.rating) / count },
      });
    }
    return created;
  });
  res.status(201).json({ review });
});

/** Returns the order's items (at today's prices) so the app can add them to the cart again. */
ordersRouter.get('/:id/reorder', async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: idSchema.parse(req.params.id), userId: req.user!.id },
    include: {
      items: { include: { variant: { include: { product: { include: { cutOptions: { where: { isActive: true } } } } } } } },
    },
  });
  if (!order) throw notFound('Order');
  const items = order.items
    .filter((i) => i.variant.isActive && i.variant.product.isActive)
    .map((i) => {
      const { variant } = i;
      const { product } = variant;
      const cut =
        product.cutOptions.find((c) => c.id === i.cutOptionId) ??
        product.cutOptions.find((c) => c.isDefault) ??
        product.cutOptions[0] ??
        null;
      return {
        variantId: variant.id,
        cutOptionId: cut?.id ?? null,
        quantity: i.quantity,
        productId: product.id,
        productSlug: product.slug,
        name: product.name,
        localName: product.localName,
        kind: product.kind,
        imageUrl: product.imageUrls[0] ?? null,
        variantLabel: variant.label,
        cutName: cut?.name ?? null,
        price: variant.price + (cut?.extraPrice ?? 0),
        mrp: variant.mrp + (cut?.extraPrice ?? 0),
      };
    });
  res.json({ storeId: order.storeId, items, skipped: order.items.length - items.length });
});
