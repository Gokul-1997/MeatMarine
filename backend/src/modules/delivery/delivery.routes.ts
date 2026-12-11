import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { notFound } from '../../lib/errors';
import { idSchema } from '../../lib/validators';
import { requireRole } from '../../middleware/auth';
import { orderInclude, serializeOrder, updateOrderStatus } from '../orders/orders.service';

/** Minimal API for a delivery-partner app (phase 2). */
export const deliveryRouter = Router();
deliveryRouter.use(requireRole('DELIVERY'));

deliveryRouter.get('/orders', async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { deliveryPartnerId: req.user!.id, status: { in: ['PACKING', 'OUT_FOR_DELIVERY'] } },
    include: orderInclude,
    orderBy: { expectedBy: 'asc' },
  });
  res.json({ orders: orders.map(serializeOrder) });
});

async function ownOrder(orderId: string, partnerId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, deliveryPartnerId: partnerId } });
  if (!order) throw notFound('Order');
  return order;
}

deliveryRouter.post('/orders/:id/picked-up', async (req, res) => {
  const order = await ownOrder(idSchema.parse(req.params.id), req.user!.id);
  res.json({ order: await updateOrderStatus(order.id, 'OUT_FOR_DELIVERY', 'Picked up by delivery partner') });
});

deliveryRouter.post('/orders/:id/delivered', async (req, res) => {
  const order = await ownOrder(idSchema.parse(req.params.id), req.user!.id);
  res.json({ order: await updateOrderStatus(order.id, 'DELIVERED') });
});
