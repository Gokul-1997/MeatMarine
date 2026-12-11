import type { Store } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { badRequest } from '../../lib/errors';
import { addDays, formatDayLabel, formatTime12, nowInZone, toMinutes, zonedToUtc } from '../../lib/time';

const ACTIVE_STATUSES = ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'] as const;

export interface SlotView {
  date: string;
  startTime: string;
  endTime: string;
  label: string;
  available: boolean;
  remaining: number;
}

export function expressStatus(store: Store, at = new Date()) {
  const now = nowInZone(at);
  const open = toMinutes(store.openTime);
  const close = toMinutes(store.closeTime);
  const available = store.expressEnabled && now.minutes >= open && now.minutes + store.expressMinutes <= close;
  return {
    available,
    etaMinutes: store.expressMinutes,
    label: available ? `Delivery in ${store.expressMinutes} mins` : 'Express unavailable right now',
    expectedBy: new Date(at.getTime() + store.expressMinutes * 60_000),
  };
}

/** Next `days` days of delivery slots with live remaining capacity. */
export async function getSlots(store: Store, days = 3) {
  const now = nowInZone();
  const templates = await prisma.slotTemplate.findMany({
    where: { storeId: store.id, isActive: true },
    orderBy: { startTime: 'asc' },
  });
  const dates = Array.from({ length: days }, (_, i) => addDays(now.date, i));

  const booked = await prisma.order.groupBy({
    by: ['slotDate', 'slotStart'],
    where: { storeId: store.id, slotDate: { in: dates }, status: { in: [...ACTIVE_STATUSES] } },
    _count: { _all: true },
  });
  const bookedMap = new Map(booked.map((b) => [`${b.slotDate}|${b.slotStart}`, b._count._all]));

  return dates.map((date) => ({
    date,
    label: formatDayLabel(date, now.date),
    slots: templates.map<SlotView>((t) => {
      const used = bookedMap.get(`${date}|${t.startTime}`) ?? 0;
      const remaining = Math.max(0, t.capacity - used);
      const tooLate = date === now.date && toMinutes(t.startTime) < now.minutes + env.SLOT_PREP_MINUTES;
      return {
        date,
        startTime: t.startTime,
        endTime: t.endTime,
        label: `${formatTime12(t.startTime)} - ${formatTime12(t.endTime)}`,
        available: !tooLate && remaining > 0,
        remaining,
      };
    }),
  }));
}

export async function getDeliveryOptions(store: Store) {
  const days = await getSlots(store);
  const firstSlot = days.flatMap((d) => d.slots).find((s) => s.available) ?? null;
  return { express: expressStatus(store), days, nextSlot: firstSlot };
}

/** Validates a requested delivery choice and returns the promised delivery time. */
export async function resolveDelivery(
  store: Store,
  choice: { deliveryType: 'EXPRESS' | 'SCHEDULED'; slotDate?: string | null; slotStart?: string | null },
) {
  if (choice.deliveryType === 'EXPRESS') {
    const express = expressStatus(store);
    if (!express.available) throw badRequest('Express delivery is not available right now. Please pick a slot.');
    return { expectedBy: express.expectedBy, slotDate: null, slotStart: null, slotEnd: null };
  }
  if (!choice.slotDate || !choice.slotStart) throw badRequest('Please choose a delivery slot');
  const days = await getSlots(store);
  const slot = days.flatMap((d) => d.slots).find((s) => s.date === choice.slotDate && s.startTime === choice.slotStart);
  if (!slot) throw badRequest('Selected delivery slot is invalid');
  if (!slot.available) throw badRequest('Selected slot is full or closed. Please pick another slot.', undefined, 'SLOT_FULL');
  return {
    expectedBy: zonedToUtc(slot.date, slot.endTime),
    slotDate: slot.date,
    slotStart: slot.startTime,
    slotEnd: slot.endTime,
  };
}
