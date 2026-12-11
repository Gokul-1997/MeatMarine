import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { cartItemsSchema, idSchema } from '../../lib/validators';
import { optionalAuth } from '../../middleware/auth';
import { getActiveStore } from '../stores/stores.service';
import { quoteCart } from './pricing.service';

export const cartRouter = Router();

cartRouter.post('/quote', optionalAuth, async (req, res) => {
  const body = z
    .object({
      storeId: idSchema,
      items: cartItemsSchema,
      couponCode: z.string().trim().max(30).nullish(),
      autoApplyBestCoupon: z.boolean().default(true),
      useWallet: z.boolean().default(true),
      deliveryType: z.enum(['EXPRESS', 'SCHEDULED']).default('SCHEDULED'),
    })
    .parse(req.body);
  await getActiveStore(body.storeId);
  res.json(await quoteCart({ ...body, userId: req.user?.id }));
});

/** Public list of offers for the "Offers" sheet. */
cartRouter.get('/coupons', async (_req, res) => {
  const now = new Date();
  const coupons = await prisma.coupon.findMany({
    where: { isActive: true, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gte: now } }] },
    orderBy: { createdAt: 'desc' },
    select: {
      code: true,
      title: true,
      description: true,
      discountType: true,
      discountValue: true,
      maxDiscount: true,
      minOrderValue: true,
      firstOrderOnly: true,
      validTo: true,
    },
  });
  res.json({ coupons });
});
