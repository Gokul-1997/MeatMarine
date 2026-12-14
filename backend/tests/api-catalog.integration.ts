/**
 * Browsing flows a customer goes through before logging in: health, delivery area, slots, home, categories,
 * product pages, search and "notify me". Each test covers the happy path and the ways it can go wrong.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { POINTS, startHarness, type ApiError, type Harness } from './support/harness';

let h: Harness;
const api = (path: string) => `/api/v1${path}`;

before(async () => {
  h = await startHarness('catalog');
}, { timeout: 60_000 });

after(async () => {
  await h?.close();
});

describe('server basics', () => {
  test('health check reports the database and providers', async () => {
    const res = await h.call<{ ok: boolean; otp: string; paymentsMocked: boolean }>('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.equal(res.data.otp, 'console');
    assert.equal(res.data.paymentsMocked, true);
  });

  test('unknown routes answer 404 in the standard error shape', async () => {
    const res = await h.call<ApiError>('GET', api('/does-not-exist'));
    assert.equal(res.status, 404);
    assert.equal(res.data.error.code, 'NOT_FOUND');
  });

  test('broken JSON is refused with 400, not a server error', async () => {
    const res = await h.call<ApiError>('POST', api('/auth/otp/send'), { raw: '{"phone": "98765' });
    assert.equal(res.status, 400);
    assert.equal(res.data.error.code, 'BAD_JSON');
  });

  test('wrong body types are validation errors with a readable message', async () => {
    const res = await h.call<ApiError>('POST', api('/auth/otp/send'), { body: { phone: 12345 } });
    assert.equal(res.status, 400);
    assert.equal(res.data.error.code, 'VALIDATION_ERROR');
    assert.match(res.data.error.message, /phone/);
  });
});

describe('delivery area', () => {
  type Serviceability = {
    serviceable: boolean;
    store?: { id: string; name: string };
    express?: { available: boolean };
    nextSlot?: { date: string } | null;
    nearestStore?: { id: string } | null;
    distanceKm?: number | null;
    message?: string;
  };

  test('a point inside the radius is served by the nearest shop', async () => {
    const res = await h.call<Serviceability>('GET', api(`/stores/serviceability?lat=${POINTS.inside.lat}&lng=${POINTS.inside.lng}`));
    assert.equal(res.status, 200);
    assert.equal(res.data.serviceable, true);
    assert.equal(res.data.store?.id, h.seed.shopA.id);
    assert.equal(typeof res.data.express?.available, 'boolean');
    assert.ok(res.data.nextSlot, 'there is always an open slot tomorrow');
  });

  test('a listed pincode is served even without a GPS point', async () => {
    const res = await h.call<Serviceability>('GET', api('/stores/serviceability?pincode=600042'));
    assert.equal(res.data.serviceable, true);
    assert.equal(res.data.store?.id, h.seed.shopA.id);
  });

  test('outside every radius: browse-only with the nearest shop and the distance', async () => {
    const res = await h.call<Serviceability>('GET', api(`/stores/serviceability?lat=${POINTS.outside.lat}&lng=${POINTS.outside.lng}`));
    assert.equal(res.status, 200);
    assert.equal(res.data.serviceable, false);
    assert.ok(res.data.nearestStore, 'customers outside the area can still browse');
    assert.ok((res.data.distanceKm ?? 0) > 6);
    assert.match(res.data.message ?? '', /We deliver within/);
  });

  test('an unknown pincode is not served and says why', async () => {
    const res = await h.call<Serviceability>('GET', api('/stores/serviceability?pincode=110001'));
    assert.equal(res.data.serviceable, false);
    assert.match(res.data.message ?? '', /110001/);
  });

  for (const [what, query] of [
    ['nothing', ''],
    ['only a latitude', '?lat=12.9'],
    ['a latitude that is not a number', '?lat=abc&lng=80.2'],
    ['a latitude out of range', '?lat=123&lng=80.2'],
    ['a 5-digit pincode', '?pincode=60004'],
  ] as const) {
    test(`refuses ${what}`, async () => {
      const res = await h.call<ApiError>('GET', api(`/stores/serviceability${query}`));
      assert.equal(res.status, 400);
      assert.equal(res.data.error.code, 'VALIDATION_ERROR');
    });
  }

  test('records interest from places we do not serve yet', async () => {
    const ok = await h.call('POST', api('/stores/service-request'), { body: { ...POINTS.outside, pincode: '560001' } });
    assert.equal(ok.status, 201);
    assert.equal(await h.prisma.serviceRequest.count(), 1);
    const bad = await h.call<ApiError>('POST', api('/stores/service-request'), { body: { lat: 'x' } });
    assert.equal(bad.status, 400);
  });

  test('slots: three days, full slots closed, unknown shop 404', async () => {
    type Slots = { days: { date: string; label: string; slots: { startTime: string; available: boolean }[] }[] };
    const res = await h.call<Slots>('GET', api(`/stores/${h.seed.shopA.id}/slots`));
    assert.equal(res.status, 200);
    assert.equal(res.data.days.length, 3);
    assert.equal(res.data.days[0].label, 'Today');
    assert.equal(res.data.days[1].label, 'Tomorrow');
    assert.ok(res.data.days[1].slots.every((s) => s.available), "all of tomorrow's slots are open");
    const missing = await h.call<ApiError>('GET', api('/stores/no-such-store/slots'));
    assert.equal(missing.status, 404);
  });
});

describe('catalog', () => {
  type Product = {
    id: string;
    slug: string;
    name: string;
    inStock: boolean;
    discountPercent: number;
    variants: { id: string; inStock: boolean; lowStock: boolean; pricePerKg: number; price: number }[];
    cutOptions: { id: string; isDefault: boolean }[];
  };

  test('home has active banners, categories, today’s catch, bestsellers and live offers only', async () => {
    type Home = { banners: { title: string }[]; categories: { slug: string }[]; todaysCatch: Product[]; bestsellers: Product[]; orderAgain: Product[]; coupons: { code: string }[] };
    const res = await h.call<Home>('GET', api(`/catalog/home?storeId=${h.seed.shopA.id}`));
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.banners.map((b) => b.title), ['Fresh catch']);
    assert.deepEqual(res.data.categories.map((c) => c.slug), ['fish', 'chicken']);
    assert.deepEqual(res.data.todaysCatch.map((p) => p.slug), ['seer-fish']);
    assert.deepEqual(res.data.bestsellers.map((p) => p.slug).sort(), ['chicken-curry-cut', 'seer-fish']);
    assert.deepEqual(res.data.orderAgain, [], 'guests have no order history');
    const codes = res.data.coupons.map((c) => c.code);
    assert.ok(codes.includes('WELCOME100') && codes.includes('FRESH10'));
    assert.ok(!codes.includes('OLDDEAL') && !codes.includes('ONEONLY'), 'expired and switched-off coupons stay hidden');
  });

  test('home still works without a shop (no stock information yet)', async () => {
    const res = await h.call<{ todaysCatch: Product[] }>('GET', api('/catalog/home'));
    assert.equal(res.status, 200);
    assert.equal(res.data.todaysCatch[0].inStock, true);
  });

  test('a stale or broken login token does not stop guests browsing', async () => {
    const res = await h.call('GET', api('/catalog/home'), { token: 'not-a-real-token' });
    assert.equal(res.status, 200);
  });

  test('category page: stock per shop, sold-out items last, prices per kg', async () => {
    const res = await h.call<{ category: { slug: string }; products: Product[] }>('GET', api(`/catalog/categories/fish/products?storeId=${h.seed.shopA.id}`));
    assert.equal(res.status, 200);
    const slugs = res.data.products.map((p) => p.slug);
    assert.ok(!slugs.includes('retired-fish'), 'switched-off products are hidden');
    assert.equal(slugs.at(-1), 'sardine', 'sold-out products go last');
    const sardine = res.data.products.find((p) => p.slug === 'sardine')!;
    assert.equal(sardine.inStock, false);
    const prawns = res.data.products.find((p) => p.slug === 'tiger-prawns')!;
    assert.equal(prawns.variants[0].lowStock, true, 'two left counts as low stock');
    const seer = res.data.products.find((p) => p.slug === 'seer-fish')!;
    assert.equal(seer.variants[0].pricePerKg, 139800);
    assert.equal(seer.discountPercent, 18);
  });

  test('the same product can be in stock in one shop and sold out in another', async () => {
    const res = await h.call<{ products: Product[] }>('GET', api(`/catalog/categories/fish/products?storeId=${h.seed.shopB.id}`));
    const seer = res.data.products.find((p) => p.slug === 'seer-fish')!;
    assert.equal(seer.variants[0].inStock, true);
    assert.equal(seer.variants[1].inStock, false);
    assert.equal(res.data.products.find((p) => p.slug === 'tiger-prawns')!.inStock, false);
  });

  test('hidden and unknown categories are 404', async () => {
    assert.equal((await h.call('GET', api('/catalog/categories/hidden/products'))).status, 404);
    assert.equal((await h.call('GET', api('/catalog/categories/nope/products'))).status, 404);
  });

  test('product page with sizes, cuts and related products', async () => {
    const res = await h.call<{ product: Product; related: Product[] }>('GET', api(`/catalog/products/seer-fish?storeId=${h.seed.shopA.id}`));
    assert.equal(res.status, 200);
    assert.equal(res.data.product.variants.length, 2);
    assert.equal(res.data.product.cutOptions.length, 3);
    assert.equal(res.data.product.cutOptions.filter((c) => c.isDefault).length, 1);
    assert.ok(res.data.related.length > 0);
    assert.ok(res.data.related.every((p) => p.slug !== 'seer-fish'), 'a product is not related to itself');
  });

  test('switched-off, hidden-category and unknown products are 404', async () => {
    const retired = await h.call<ApiError>('GET', api('/catalog/products/retired-fish'));
    assert.equal(retired.status, 404);
    assert.equal(retired.data.error.message, 'Product not found');
    assert.equal((await h.call('GET', api('/catalog/products/hidden-item'))).status, 404);
    assert.equal((await h.call('GET', api('/catalog/products/no-such-fish'))).status, 404);
  });

  test('search finds English names, local names, tags and categories, in any case', async () => {
    const find = async (q: string) =>
      (await h.call<{ products: Product[] }>('GET', api(`/catalog/search?q=${encodeURIComponent(q)}&storeId=${h.seed.shopA.id}`))).data.products.map((p) => p.slug);
    assert.deepEqual(await find('vanjaram'), ['seer-fish']);
    assert.deepEqual(await find('SEER'), ['seer-fish']);
    assert.deepEqual(await find('eral'), ['tiger-prawns']);
    assert.ok((await find('chicken')).includes('chicken-curry-cut'));
    assert.deepEqual(await find('zzzz'), []);
    assert.ok(!(await find('retired')).length, 'switched-off products never appear');
    assert.deepEqual(await find('hidden'), [], 'products in a hidden category never appear');
  });

  test('search refuses an empty or very long query', async () => {
    assert.equal((await h.call('GET', api('/catalog/search?q='))).status, 400);
    assert.equal((await h.call('GET', api('/catalog/search?q=%20%20'))).status, 400);
    assert.equal((await h.call('GET', api(`/catalog/search?q=${'a'.repeat(61)}`))).status, 400);
  });

  test('search treats special characters as plain text', async () => {
    const res = await h.call<{ products: Product[] }>('GET', api(`/catalog/search?q=${encodeURIComponent("%_' OR 1=1 --")}`));
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.products, []);
  });

  test('notify me: login needed, works once logged in, repeat is fine, bad input refused', async () => {
    const productId = h.seed.products.sardine.id;
    const guest = await h.call<ApiError>('POST', api(`/catalog/products/${productId}/notify-me`), { body: { storeId: h.seed.shopA.id } });
    assert.equal(guest.status, 401);
    const session = await h.login('9811000001');
    const first = await h.call('POST', api(`/catalog/products/${productId}/notify-me`), { token: session.accessToken, body: { storeId: h.seed.shopA.id } });
    assert.equal(first.status, 201);
    const again = await h.call('POST', api(`/catalog/products/${productId}/notify-me`), { token: session.accessToken, body: { storeId: h.seed.shopA.id } });
    assert.equal(again.status, 201);
    assert.equal(await h.prisma.stockAlert.count({ where: { userId: session.user.id } }), 1);
    const noStore = await h.call<ApiError>('POST', api(`/catalog/products/${productId}/notify-me`), { token: session.accessToken, body: {} });
    assert.equal(noStore.status, 400);
    const unknown = await h.call<ApiError>('POST', api('/catalog/products/no-such-product/notify-me'), { token: session.accessToken, body: { storeId: h.seed.shopA.id } });
    assert.equal(unknown.status, 404, 'an unknown product is not found, not a server error');
  });
});
