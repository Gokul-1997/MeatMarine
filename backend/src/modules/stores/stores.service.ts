import type { Store } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { distanceKm } from '../../lib/geo';
import { notFound } from '../../lib/errors';

/**
 * Finds the nearest active store that delivers to the given point and/or pincode.
 * With only a pincode (manual entry), stores that list that pincode are matched.
 */
export async function findServingStore(lat?: number, lng?: number, pincode?: string | null) {
  const stores = await prisma.store.findMany({ where: { isActive: true } });
  const hasPoint = lat !== undefined && lng !== undefined;
  const candidates = stores
    .map((store) => ({ store, distance: hasPoint ? distanceKm(lat, lng, store.lat, store.lng) : 0 }))
    .filter(
      ({ store, distance }) =>
        (hasPoint && distance <= store.deliveryRadiusKm) || (!!pincode && store.pincodes.includes(pincode)),
    )
    .sort((a, b) => a.distance - b.distance);
  return candidates[0] ?? null;
}

/**
 * The store a customer outside every delivery area can still browse: the nearest active store
 * to their point, or the oldest one when only a pincode is known. Orders are still refused
 * unless the delivery address is inside the store's area.
 */
export async function findBrowseStore(lat?: number, lng?: number): Promise<{ store: Store; distance: number | null } | null> {
  const stores = await prisma.store.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });
  if (stores.length === 0) return null;
  if (lat === undefined || lng === undefined) return { store: stores[0], distance: null };
  let best = { store: stores[0], distance: distanceKm(lat, lng, stores[0].lat, stores[0].lng) };
  for (const store of stores.slice(1)) {
    const distance = distanceKm(lat, lng, store.lat, store.lng);
    if (distance < best.distance) best = { store, distance };
  }
  return best;
}

export async function getActiveStore(storeId: string) {
  const store = await prisma.store.findFirst({ where: { id: storeId, isActive: true } });
  if (!store) throw notFound('Store');
  return store;
}
