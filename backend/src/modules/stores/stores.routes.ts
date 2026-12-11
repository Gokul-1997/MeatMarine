import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { idSchema } from '../../lib/validators';
import { findServingStore, getActiveStore } from './stores.service';
import { getDeliveryOptions } from './slots.service';

export const storesRouter = Router();

const pointSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  pincode: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});

const lookupSchema = pointSchema
  .partial({ lat: true, lng: true })
  .refine((v) => (v.lat !== undefined && v.lng !== undefined) || v.pincode, 'Send lat & lng or a pincode');

storesRouter.get('/serviceability', async (req, res) => {
  const { lat, lng, pincode } = lookupSchema.parse(req.query);
  const match = await findServingStore(lat, lng, pincode);
  if (!match) {
    return res.json({
      serviceable: false,
      message: "We're not delivering here yet. We'll let you know as soon as we reach your area!",
    });
  }
  const { store, distance } = match;
  const delivery = await getDeliveryOptions(store);
  res.json({
    serviceable: true,
    distanceKm: Math.round(distance * 10) / 10,
    store: {
      id: store.id,
      name: store.name,
      city: store.city,
      address: store.address,
      phone: store.phone,
      lat: store.lat,
      lng: store.lng,
      openTime: store.openTime,
      closeTime: store.closeTime,
    },
    express: delivery.express,
    nextSlot: delivery.nextSlot,
  });
});

/** Capture demand from un-serviceable locations (helps decide where to open the next store). */
storesRouter.post('/service-request', async (req, res) => {
  const body = pointSchema.extend({ phone: z.string().max(15).optional() }).parse(req.body);
  await prisma.serviceRequest.create({ data: body });
  res.status(201).json({ ok: true });
});

storesRouter.get('/:storeId/slots', async (req, res) => {
  const store = await getActiveStore(idSchema.parse(req.params.storeId));
  res.json(await getDeliveryOptions(store));
});
