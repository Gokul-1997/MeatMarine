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

export async function getActiveStore(storeId: string) {
  const store = await prisma.store.findFirst({ where: { id: storeId, isActive: true } });
  if (!store) throw notFound('Store');
  return store;
}
