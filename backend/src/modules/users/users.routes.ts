import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { notFound } from '../../lib/errors';
import { idSchema, patchSchema, phoneSchema } from '../../lib/validators';
import { requireAuth } from '../../middleware/auth';
import { publicUser } from '../auth/auth.service';

export const usersRouter = Router();
usersRouter.use(requireAuth);

// ───────────── Profile ─────────────

usersRouter.get('/me', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) throw notFound('User');
  res.json({ user: publicUser(user) });
});

usersRouter.patch('/me', async (req, res) => {
  const body = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      email: z.email().optional().or(z.literal('').transform(() => undefined)),
    })
    .parse(req.body);
  const user = await prisma.user.update({ where: { id: req.user!.id }, data: body });
  res.json({ user: publicUser(user) });
});

usersRouter.put('/me/push-token', async (req, res) => {
  const { token } = z.object({ token: z.string().max(200).nullable() }).parse(req.body);
  await prisma.user.update({ where: { id: req.user!.id }, data: { pushToken: token } });
  res.json({ ok: true });
});

// ───────────── Addresses ─────────────

const addressSchema = z.object({
  label: z.enum(['HOME', 'WORK', 'OTHER']).default('HOME'),
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(120).optional(),
  city: z.string().trim().min(2).max(80),
  pincode: z.string().regex(/^\d{6}$/, 'Enter a valid 6 digit pincode'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  isDefault: z.boolean().optional(),
});

// an edit changes only the fields it sends (a name change must not reset the label to HOME)
const addressUpdateSchema = patchSchema(addressSchema);

usersRouter.get('/addresses', async (req, res) => {
  const addresses = await prisma.address.findMany({
    where: { userId: req.user!.id, isDeleted: false },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
  });
  res.json({ addresses });
});

usersRouter.post('/addresses', async (req, res) => {
  const body = addressSchema.parse(req.body);
  const userId = req.user!.id;
  const count = await prisma.address.count({ where: { userId, isDeleted: false } });
  const isDefault = body.isDefault ?? count === 0;
  const address = await prisma.$transaction(async (tx) => {
    if (isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.address.create({ data: { ...body, isDefault, userId } });
  });
  res.status(201).json({ address });
});

usersRouter.patch('/addresses/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const body = addressUpdateSchema.parse(req.body);
  const userId = req.user!.id;
  const existing = await prisma.address.findFirst({ where: { id, userId, isDeleted: false } });
  if (!existing) throw notFound('Address');
  const address = await prisma.$transaction(async (tx) => {
    if (body.isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.address.update({ where: { id }, data: body });
  });
  res.json({ address });
});

usersRouter.delete('/addresses/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  // soft delete: past orders keep a snapshot anyway, but we keep history intact
  const result = await prisma.address.updateMany({
    where: { id, userId: req.user!.id },
    data: { isDeleted: true, isDefault: false },
  });
  if (!result.count) throw notFound('Address');
  res.json({ ok: true });
});

// ───────────── Wallet & referrals ─────────────

usersRouter.get('/wallet', async (req, res) => {
  const [user, transactions] = await Promise.all([
    prisma.user.findUnique({ where: { id: req.user!.id }, select: { walletBalance: true } }),
    prisma.walletTransaction.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ]);
  res.json({ balance: user?.walletBalance ?? 0, transactions });
});

usersRouter.get('/referral', async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: { referralCode: true, _count: { select: { referrals: true } } },
  });
  const earned = await prisma.walletTransaction.aggregate({
    where: { userId: req.user!.id, reason: { startsWith: 'Referral reward' } },
    _sum: { amount: true },
  });
  res.json({
    code: user?.referralCode,
    reward: env.REFERRAL_REWARD,
    invited: user?._count.referrals ?? 0,
    earned: earned._sum.amount ?? 0,
    message: `Use my code ${user?.referralCode} on Meat Marine and get ₹${env.REFERRAL_REWARD / 100} in your wallet after your first order. Fresh fish & meat delivered to your door!`,
  });
});

// ───────────── Notifications ─────────────

usersRouter.get('/notifications', async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const unread = notifications.filter((n) => !n.readAt).length;
  res.json({ notifications, unread });
});

usersRouter.post('/notifications/read-all', async (req, res) => {
  await prisma.notification.updateMany({
    where: { userId: req.user!.id, readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ ok: true });
});
