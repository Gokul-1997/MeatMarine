/**
 * Shared set-up for the API flow tests: a fresh PostgreSQL schema on the LOCAL database, a small test catalog,
 * the real Express app on a loopback port, and a fake SMS provider that records login codes.
 *
 * Nothing outside the generated schema is touched, and the schema is dropped afterwards.
 * Override the database with API_TEST_DATABASE_URL (defaults to DATABASE_URL from backend/.env).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { PrismaClient, type Role } from '@prisma/client';
import { config } from 'dotenv';

config({ quiet: true });

export const TEST_CONSTANTS = {
  MIN_ORDER_VALUE: 19900,
  DELIVERY_FEE: 3900,
  FREE_DELIVERY_ABOVE: 49900,
  EXPRESS_FEE: 2900,
  REFERRAL_REWARD: 10000,
};

export interface Harness {
  base: string;
  prisma: PrismaClient;
  seed: Seed;
  /** Last login code the fake SMS provider received for a phone. */
  lastCode(phone: string): string;
  /** HTTP call with JSON in and out. */
  call<T = unknown>(method: string, path: string, opts?: { token?: string; body?: unknown; raw?: string }): Promise<{ status: number; data: T }>;
  /** Logs in through the real OTP endpoints and returns the session. */
  login(phone: string, extra?: { referralCode?: string; staffOnly?: boolean }): Promise<Session>;
  close(): Promise<void>;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  isNewUser: boolean;
  user: { id: string; phone: string; role: Role; name: string | null; referralCode: string; walletBalance: number };
}

export type ApiError = { error: { code: string; message: string; details?: unknown } };

export async function startHarness(name: string): Promise<Harness> {
  const databaseUrl = process.env.API_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  assert.ok(databaseUrl, 'Set API_TEST_DATABASE_URL (or DATABASE_URL in backend/.env) to a local PostgreSQL database');
  const url = new URL(databaseUrl);
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol), 'API tests need PostgreSQL');
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'API tests refuse non-local database hosts');
  assert.equal(url.searchParams.has('host'), false, 'A database host override is not allowed in tests');
  assert.equal(url.searchParams.has('options'), false, 'Database options overrides are not allowed in tests');
  const schemaName = `api_${name}_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
  url.searchParams.set('schema', schemaName);
  url.searchParams.set('connection_limit', '10');

  // Never real SMS, real payments, fixed codes or the developer's .env secrets.
  Object.assign(process.env, {
    DOTENV_CONFIG_PATH: '/tmp/meat-marine-api-test-no-env',
    NODE_ENV: 'test',
    DATABASE_URL: url.toString(),
    JWT_ACCESS_SECRET: 'api-test-access-secret',
    JWT_REFRESH_SECRET: 'api-test-refresh-secret',
    OTP_SECRET: 'api-test-otp-secret',
    OTP_PROVIDER: 'console',
    OTP_ON_SCREEN: 'no',
    DEV_FIXED_OTP: '',
    MSG91_AUTH_KEY: '',
    MSG91_TEMPLATE_ID: '',
    TEST_LOGIN_PHONES: '',
    TEST_LOGIN_OTP: '',
    RAZORPAY_KEY_ID: '',
    RAZORPAY_KEY_SECRET: '',
    RAZORPAY_WEBHOOK_SECRET: 'api-test-webhook-secret',
    APP_TIMEZONE: 'Asia/Kolkata',
    ...Object.fromEntries(Object.entries(TEST_CONSTANTS).map(([k, v]) => [k, String(v)])),
    SLOT_PREP_MINUTES: '60',
    WEIGHT_TOLERANCE_PERCENT: '2',
    CANCEL_WINDOW_STATUSES: 'PLACED,CONFIRMED',
  });

  const admin = new PrismaClient({ datasourceUrl: url.toString() });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schemaName}"`);
  const [current] = await admin.$queryRaw<{ name: string }[]>`SELECT current_schema() AS name`;
  assert.equal(current?.name, schemaName, 'Migrations must target only the new schema');
  const migrationsDir = join(process.cwd(), 'prisma/migrations');
  for (const dir of readdirSync(migrationsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const sql = readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8');
    for (const statement of sql.split(';').filter((part) => part.trim())) await admin.$executeRawUnsafe(statement);
  }

  const { prisma } = await import('../../src/lib/prisma');
  const { otpProvider } = await import('../../src/lib/otp-provider');
  const { logger } = await import('../../src/lib/logger');
  logger.level = 'silent';
  const sms: { phone: string; code: string }[] = [];
  otpProvider.send = async (phone, code) => {
    sms.push({ phone, code });
  };

  const seed = await seedCatalog(prisma);

  const { createApp } = await import('../../src/app');
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function call<T>(method: string, path: string, opts: { token?: string; body?: unknown; raw?: string } = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(opts.body !== undefined || opts.raw !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
    const text = await res.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    return { status: res.status, data: data as T };
  }

  function lastCode(phone: string) {
    const entry = sms.filter((s) => s.phone === phone).at(-1);
    assert.ok(entry, `no login code was sent to ${phone}`);
    return entry.code;
  }

  async function login(phone: string, extra: { referralCode?: string; staffOnly?: boolean } = {}) {
    // A second login for the same phone inside the 30 s cooldown would be refused; tests reuse sessions instead.
    await prisma.otpRequest.updateMany({ where: { phone }, data: { createdAt: new Date(Date.now() - 31_000) } });
    const sent = await call('POST', '/api/v1/auth/otp/send', { body: { phone } });
    assert.equal(sent.status, 200, `OTP send failed for ${phone}: ${JSON.stringify(sent.data)}`);
    const verified = await call<Session>('POST', '/api/v1/auth/otp/verify', { body: { phone, code: lastCode(phone), ...extra } });
    assert.equal(verified.status, 200, `OTP verify failed for ${phone}: ${JSON.stringify(verified.data)}`);
    return verified.data;
  }

  async function close() {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
    await prisma.$disconnect();
    try {
      // schemaName was generated above: no existing data is ever dropped.
      await admin.$executeRawUnsafe(`DROP SCHEMA "${schemaName}" CASCADE`);
    } finally {
      await admin.$disconnect();
    }
  }

  return { base, prisma: prisma as unknown as PrismaClient, seed, lastCode, call, login, close };
}

// ───────────── Test catalog ─────────────

export type Seed = Awaited<ReturnType<typeof seedCatalog>>;

/** A point inside the main test shop's 6 km radius, and one far outside every shop. */
export const POINTS = {
  inside: { lat: 12.985, lng: 80.221 },
  shopA: { lat: 12.9815, lng: 80.218 },
  shopB: { lat: 13.0827, lng: 80.2707 },
  outside: { lat: 13.3409, lng: 77.101 },
};

async function seedCatalog(prisma: PrismaClient) {
  const shopA = await prisma.store.create({
    data: {
      name: 'Test Shop A',
      address: '1 Test Street',
      city: 'Testpur',
      ...POINTS.shopA,
      phone: '+910000000000',
      pincodes: ['600042'],
      deliveryRadiusKm: 6,
      openTime: '00:00',
      closeTime: '23:59',
      expressMinutes: 90,
    },
  });
  const shopB = await prisma.store.create({
    data: { name: 'Test Shop B', address: '2 Test Road', city: 'Testpur', ...POINTS.shopB, phone: '+910000000001', pincodes: [], deliveryRadiusKm: 5 },
  });
  await prisma.slotTemplate.createMany({
    data: [
      { storeId: shopA.id, startTime: '06:00', endTime: '08:00', capacity: 25 },
      { storeId: shopA.id, startTime: '08:00', endTime: '10:00', capacity: 25 },
      { storeId: shopA.id, startTime: '18:00', endTime: '20:00', capacity: 1 },
      { storeId: shopB.id, startTime: '07:00', endTime: '09:00', capacity: 25 },
    ],
  });

  const fish = await prisma.category.create({ data: { slug: 'fish', name: 'Fish', localName: 'மீன்', sortOrder: 1, color: '#E3F2FD' } });
  const chicken = await prisma.category.create({ data: { slug: 'chicken', name: 'Chicken', sortOrder: 2 } });
  const hidden = await prisma.category.create({ data: { slug: 'hidden', name: 'Hidden', isActive: false, sortOrder: 3 } });

  const seer = await prisma.product.create({
    data: {
      slug: 'seer-fish',
      name: 'Seer Fish',
      localName: 'Vanjaram',
      description: 'Firm, mildly sweet fish',
      kind: 'FISH',
      source: 'SEA',
      categoryId: fish.id,
      tags: ['vanjaram', 'king fish'],
      isBestseller: true,
      isTodaysCatch: true,
      catchNote: 'Landed this morning',
      sortOrder: 1,
      variants: {
        create: [
          { label: '500 g', grossWeightG: 500, netWeightG: 410, serves: 2, mrp: 84900, price: 69900, sortOrder: 1 },
          { label: '1 kg', grossWeightG: 1000, netWeightG: 820, serves: 4, mrp: 159900, price: 134900, sortOrder: 2 },
        ],
      },
      cutOptions: {
        create: [
          { name: 'Steaks', yieldPercent: 82, isDefault: true, sortOrder: 1 },
          { name: 'Curry cut', yieldPercent: 88, sortOrder: 2 },
          { name: 'Fillet', yieldPercent: 55, extraPrice: 6000, sortOrder: 3 },
        ],
      },
    },
    include: { variants: { orderBy: { sortOrder: 'asc' } }, cutOptions: { orderBy: { sortOrder: 'asc' } } },
  });
  const sardine = await prisma.product.create({
    data: {
      slug: 'sardine',
      name: 'Sardine',
      localName: 'Mathi',
      description: 'Small oily fish',
      kind: 'FISH',
      source: 'SEA',
      categoryId: fish.id,
      tags: ['mathi'],
      sortOrder: 2,
      variants: { create: [{ label: '500 g', grossWeightG: 500, netWeightG: 400, mrp: 21900, price: 16900 }] },
    },
    include: { variants: true },
  });
  const prawns = await prisma.product.create({
    data: {
      slug: 'tiger-prawns',
      name: 'Tiger Prawns',
      localName: 'Eral',
      description: 'Large prawns, cleaned and deveined',
      kind: 'SEAFOOD',
      source: 'SEA',
      categoryId: fish.id,
      tags: ['eral'],
      sortOrder: 3,
      variants: { create: [{ label: '250 g', grossWeightG: 250, netWeightG: 160, mrp: 34900, price: 29900 }] },
    },
    include: { variants: true },
  });
  const chickenCurry = await prisma.product.create({
    data: {
      slug: 'chicken-curry-cut',
      name: 'Chicken Curry Cut',
      description: 'Skinless curry cut pieces',
      kind: 'CHICKEN',
      source: 'FARM',
      categoryId: chicken.id,
      tags: ['kozhi'],
      isBestseller: true,
      variants: { create: [{ label: '500 g', grossWeightG: 500, netWeightG: 500, mrp: 17900, price: 14900 }] },
    },
    include: { variants: true },
  });
  const retired = await prisma.product.create({
    data: {
      slug: 'retired-fish',
      name: 'Retired Fish',
      description: 'No longer sold',
      kind: 'FISH',
      categoryId: fish.id,
      isActive: false,
      variants: { create: [{ label: '500 g', grossWeightG: 500, netWeightG: 400, mrp: 20000, price: 18000 }] },
    },
    include: { variants: true },
  });
  await prisma.product.create({
    data: {
      slug: 'hidden-item',
      name: 'Hidden Item',
      description: 'In a hidden category',
      kind: 'FISH',
      categoryId: hidden.id,
      variants: { create: [{ label: '500 g', grossWeightG: 500, netWeightG: 400, mrp: 20000, price: 18000 }] },
    },
  });

  const [seer500, seer1kg] = seer.variants;
  await prisma.inventory.createMany({
    data: [
      { storeId: shopA.id, variantId: seer500.id, quantity: 20 },
      { storeId: shopA.id, variantId: seer1kg.id, quantity: 10 },
      { storeId: shopA.id, variantId: sardine.variants[0].id, quantity: 0 },
      { storeId: shopA.id, variantId: prawns.variants[0].id, quantity: 2 },
      { storeId: shopA.id, variantId: chickenCurry.variants[0].id, quantity: 50 },
      { storeId: shopA.id, variantId: retired.variants[0].id, quantity: 10 },
      { storeId: shopB.id, variantId: seer500.id, quantity: 5 },
    ],
  });

  const day = 86400_000;
  await prisma.coupon.createMany({
    data: [
      { code: 'WELCOME100', title: '₹100 off your first order', description: 'First order only', discountType: 'FLAT', discountValue: 10000, minOrderValue: 49900, firstOrderOnly: true },
      { code: 'FRESH10', title: '10% off', description: 'Up to ₹150', discountType: 'PERCENT', discountValue: 10, maxDiscount: 15000, minOrderValue: 29900 },
      { code: 'OLDDEAL', title: 'Expired deal', description: 'Gone', discountType: 'FLAT', discountValue: 5000, validFrom: new Date(Date.now() - 10 * day), validTo: new Date(Date.now() - day) },
      { code: 'ONEONLY', title: 'One use in total', description: 'Limited', discountType: 'FLAT', discountValue: 2000, usageLimit: 1, isActive: false },
    ],
  });
  await prisma.banner.createMany({
    data: [
      { title: 'Fresh catch', subtitle: 'Every morning', deeplink: 'category/fish', sortOrder: 1 },
      { title: 'Old banner', isActive: false, sortOrder: 2 },
    ],
  });

  const staff = async (phone: string, role: Role, storeId?: string, name?: string) =>
    prisma.user.create({ data: { phone, role, storeId, name, referralCode: `T${phone}` } });
  const users = {
    admin: await staff('9000000101', 'ADMIN', undefined, 'Test Admin'),
    managerA: await staff('9000000102', 'STORE_MANAGER', shopA.id, 'Manager A'),
    managerNoStore: await staff('9000000103', 'STORE_MANAGER'),
    riderA: await staff('9000000104', 'DELIVERY', shopA.id, 'Rider A'),
    riderB: await staff('9000000105', 'DELIVERY', shopB.id, 'Rider B'),
  };

  return {
    shopA,
    shopB,
    categories: { fish, chicken, hidden },
    products: { seer, sardine, prawns, chickenCurry, retired },
    variants: {
      seer500,
      seer1kg,
      sardine: sardine.variants[0],
      prawns: prawns.variants[0],
      chicken: chickenCurry.variants[0],
      retired: retired.variants[0],
    },
    cuts: { steaks: seer.cutOptions[0], curry: seer.cutOptions[1], fillet: seer.cutOptions[2] },
    users,
  };
}

/** Tomorrow's date in the shop's time zone, as YYYY-MM-DD (tomorrow's slots are always open). */
export function tomorrowInIndia() {
  const now = new Date(Date.now() + 5.5 * 3600_000 + 86400_000);
  return now.toISOString().slice(0, 10);
}

/** A valid address body inside the delivery area. */
export function addressBody(overrides: Record<string, unknown> = {}) {
  return {
    label: 'HOME',
    name: 'Test Customer',
    phone: '9876500000',
    line1: '12 Test Nagar',
    city: 'Testpur',
    pincode: '600042',
    ...POINTS.inside,
    ...overrides,
  };
}
