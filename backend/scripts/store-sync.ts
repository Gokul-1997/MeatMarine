/* eslint-disable no-console */
/**
 * Copies the STORE_* values from backend/.env into the database (name, address, location,
 * delivery pincodes, opening hours). Run after editing them:  npm run store:sync
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { storeConfig } from '../prisma/store-config';

const prisma = new PrismaClient();

async function main() {
  const stores = await prisma.store.findMany({ orderBy: { createdAt: 'asc' }, select: { id: true, name: true } });
  if (stores.length === 0) throw new Error('No store in the database yet – run the first-install seed first');
  if (stores.length > 1) throw new Error(`There are ${stores.length} stores – this script only updates a single-store setup`);

  const data = storeConfig();
  const store = await prisma.store.update({ where: { id: stores[0].id }, data });
  console.log(`✅ Store updated: ${store.name}`);
  console.log(`   ${store.address} (${store.lat}, ${store.lng})`);
  console.log(`   Delivers within ${store.deliveryRadiusKm} km + pincodes ${store.pincodes.join(', ')}`);
  console.log(`   Open ${store.openTime}–${store.closeTime}, express in ${store.expressMinutes} min, phone ${store.phone}`);
}

main()
  .catch((e: unknown) => {
    console.error(`❌ ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
