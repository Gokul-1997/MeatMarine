/**
 * The shop's catalogue tools in the admin panel: uploading photos (and the files that are refused), serving them,
 * saving a whole product page at once (and the mistakes that are refused), categories, banners, updates that must
 * change only what they send, and the sales trend on the dashboard.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { addressBody, startHarness, tomorrowInIndia, type ApiError, type Harness, type Session } from './support/harness';

let h: Harness;
let admin: Session;
let manager: Session;
let customer: Session;
const api = (path: string) => `/api/v1${path}`;

// ───────────── Test pictures (headers only: the server reads the size, it never decodes the picture) ─────────────

function jpeg(width: number, height: number, tail = Buffer.alloc(0)) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const note = randomBytes(24); // makes every test picture different
  const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, note.length + 2]), note]);
  const sof = Buffer.alloc(19);
  sof.writeUInt16BE(0xffc0, 0);
  sof.writeUInt16BE(17, 2);
  sof[4] = 8;
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  sof[9] = 3;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, com, sof, Buffer.from([0xff, 0xd9]), tail]);
}

function png(width: number, height: number) {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'latin1');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr[16] = 8;
  ihdr[17] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, randomBytes(16)]);
}

function webp(width: number, height: number) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'latin1');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'latin1');
  buf.write('VP8X', 12, 'latin1');
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return Buffer.concat([buf, randomBytes(16)]);
}

type Media = { id: string; ext: string; path: string; url: string; width: number; height: number; size: number };

/** token null: send no login at all */
async function upload(body: Buffer, type = 'image/jpeg', token: string | null = admin.accessToken) {
  const res = await fetch(`${h.base}${api('/admin/media')}`, {
    method: 'POST',
    headers: { 'Content-Type': type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: new Uint8Array(body),
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, data: data as { media: Media } & ApiError };
}

async function photo(width = 1280, height = 960) {
  const res = await upload(jpeg(width, height));
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return res.data.media;
}

// ───────────── Product page helpers ─────────────

type AdminVariant = { id: string; label: string; grossWeightG: number; netWeightG: number; pieces: string | null; serves: number | null; mrp: number; price: number; isActive: boolean; sortOrder: number; stock: number | null };
type AdminCut = { id: string; name: string; description: string | null; yieldPercent: number | null; extraPrice: number; isDefault: boolean; isActive: boolean };
type AdminProduct = {
  id: string;
  slug: string;
  name: string;
  localName: string | null;
  description: string;
  kind: string;
  source: string;
  categoryId: string;
  imageUrls: string[];
  tags: string[];
  isBestseller: boolean;
  isTodaysCatch: boolean;
  catchNote: string | null;
  isActive: boolean;
  sortOrder: number;
  variants: AdminVariant[];
  cutOptions: AdminCut[];
};

async function getProduct(id: string, storeId?: string) {
  const res = await h.call<{ product: AdminProduct }>('GET', api(`/admin/products/${id}${storeId ? `?storeId=${storeId}` : ''}`), { token: admin.accessToken });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data.product;
}

/** The body the admin panel sends when the product page is saved. */
function pageBody(p: AdminProduct) {
  return {
    name: p.name,
    localName: p.localName,
    description: p.description,
    kind: p.kind,
    source: p.source,
    categoryId: p.categoryId,
    imageUrls: p.imageUrls,
    tags: p.tags,
    isBestseller: p.isBestseller,
    isTodaysCatch: p.isTodaysCatch,
    catchNote: p.catchNote,
    isActive: p.isActive,
    sortOrder: p.sortOrder,
    variants: p.variants.map(({ id, label, grossWeightG, netWeightG, pieces, serves, mrp, price, isActive }) => ({ id, label, grossWeightG, netWeightG, pieces, serves, mrp, price, isActive })),
    cutOptions: p.cutOptions.map(({ id, name, description, yieldPercent, extraPrice, isDefault, isActive }) => ({ id, name, description, yieldPercent, extraPrice, isDefault, isActive })),
  };
}

const savePage = (id: string, body: unknown, token = admin.accessToken, query = '') =>
  h.call<{ product: AdminProduct } & ApiError>('PUT', api(`/admin/products/${id}${query}`), { token, body });

before(async () => {
  h = await startHarness('photos');
  admin = await h.login('9000000101', { staffOnly: true });
  manager = await h.login('9000000102', { staffOnly: true });
  customer = await h.login('9844000201');
}, { timeout: 60_000 });

after(async () => {
  await h?.close();
});

describe('photo upload', () => {
  test('a JPG, PNG or WebP photo is stored and served with long caching', async () => {
    const bytes = jpeg(1280, 960);
    const res = await upload(bytes);
    assert.equal(res.status, 201, JSON.stringify(res.data));
    const m = res.data.media;
    assert.deepEqual([m.width, m.height, m.ext, m.size], [1280, 960, 'jpg', bytes.length]);
    assert.match(m.path, /^\/media\/[a-z0-9]+\.jpg$/);
    assert.equal(m.url, `${h.base}${m.path}`);

    const served = await fetch(m.url);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/jpeg');
    assert.match(served.headers.get('cache-control') ?? '', /immutable/);
    assert.equal(served.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.deepEqual(Buffer.from(await served.arrayBuffer()), bytes, 'the photo comes back byte for byte');

    // (fetch adds "Cache-Control: no-cache" to conditional requests unless one is given; phones and browsers do not)
    const again = await fetch(m.url, { headers: { 'If-None-Match': served.headers.get('etag') ?? '', 'Cache-Control': 'max-age=0' } });
    assert.equal(again.status, 304, 'a phone that already has the photo is not sent it again');

    const pngRes = await upload(png(800, 800), 'image/png');
    assert.equal(pngRes.status, 201);
    assert.deepEqual([pngRes.data.media.ext, pngRes.data.media.width, pngRes.data.media.height], ['png', 800, 800]);
    const webpRes = await upload(webp(1200, 571), 'image/webp');
    assert.equal(webpRes.status, 201);
    assert.deepEqual([webpRes.data.media.ext, webpRes.data.media.width, webpRes.data.media.height], ['webp', 1200, 571]);
    assert.equal((await fetch(webpRes.data.media.url)).headers.get('content-type'), 'image/webp');
  });

  test('the same photo uploaded twice is stored once', async () => {
    const bytes = jpeg(1000, 750);
    const first = await upload(bytes);
    const second = await upload(bytes);
    assert.equal(second.status, 201);
    assert.equal(second.data.media.id, first.data.media.id);
    assert.equal(await h.prisma.mediaFile.count({ where: { id: first.data.media.id } }), 1);
  });

  test('only the shop owner can upload', async () => {
    assert.equal((await upload(jpeg(1280, 960), 'image/jpeg', null)).status, 401);
    assert.equal((await upload(jpeg(1280, 960), 'image/jpeg', customer.accessToken)).status, 403);
    assert.equal((await upload(jpeg(1280, 960), 'image/jpeg', manager.accessToken)).status, 403, 'a store manager cannot change photos');
  });

  test('files that are not usable photos are refused with a clear reason', async () => {
    const text = await upload(Buffer.from('hello'), 'text/plain');
    assert.equal(text.status, 415);
    assert.equal(text.data.error.code, 'UNSUPPORTED_IMAGE');

    const gif = await upload(Buffer.from('GIF89a......'), 'image/gif');
    assert.equal(gif.status, 415);

    const fake = await upload(randomBytes(2000), 'image/jpeg');
    assert.equal(fake.status, 415, 'a file that only claims to be a JPG is refused');
    assert.equal(fake.data.error.code, 'UNSUPPORTED_IMAGE');

    const empty = await upload(Buffer.alloc(0));
    assert.ok([400, 415].includes(empty.status), `empty file: ${empty.status}`);

    const tiny = await upload(jpeg(120, 90));
    assert.equal(tiny.status, 400);
    assert.equal(tiny.data.error.code, 'IMAGE_TOO_SMALL');
    assert.match(tiny.data.error.message, /120 × 90/);

    const huge = await upload(jpeg(1280, 960, Buffer.alloc(2 * 1024 * 1024 + 10)));
    assert.equal(huge.status, 413);
    assert.equal(huge.data.error.code, 'TOO_LARGE');
    assert.match(huge.data.error.message, /under 2 MB/);
  });

  test('unknown photo addresses are not found', async () => {
    const m = await photo();
    for (const path of ['/media/doesnotexist000000000000.jpg', `/media/${m.id}.png`, '/media/..%2F..%2Fetc%2Fpasswd', `/media/${m.id}`]) {
      assert.equal((await fetch(`${h.base}${path}`)).status, 404, path);
    }
  });
});

describe('product photos in the app', () => {
  test('photos are stored as paths and given to the app as full addresses on the host it used', async () => {
    const [a, b] = [await photo(), await photo()];
    const seer = await getProduct(h.seed.products.seer.id);
    // the second photo comes back from the panel as a full address: it is still stored as our path
    const saved = await savePage(seer.id, { ...pageBody(seer), imageUrls: [a.path, b.url] });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    const row = await h.prisma.product.findUniqueOrThrow({ where: { id: seer.id } });
    assert.deepEqual(row.imageUrls, [a.path, b.path]);
    assert.deepEqual(saved.data.product.imageUrls, [`${h.base}${a.path}`, `${h.base}${b.path}`]);

    const page = await h.call<{ product: { imageUrl: string; imageUrls: string[] } }>('GET', api('/catalog/products/seer-fish'));
    assert.equal(page.data.product.imageUrl, `${h.base}${a.path}`, 'the first photo is the cover');
    assert.deepEqual(page.data.product.imageUrls, [`${h.base}${a.path}`, `${h.base}${b.path}`]);

    // behind nginx with HTTPS the addresses follow the scheme the phone used
    const secure = await fetch(`${h.base}${api('/catalog/products/seer-fish')}`, { headers: { 'X-Forwarded-Proto': 'https' } });
    const body = (await secure.json()) as { product: { imageUrl: string } };
    assert.equal(body.product.imageUrl, `${h.base.replace('http:', 'https:')}${a.path}`);

    const list = await h.call<{ products: { slug: string; imageUrl: string | null }[] }>('GET', api(`/catalog/categories/fish/products?storeId=${h.seed.shopA.id}`));
    assert.equal(list.data.products.find((p) => p.slug === 'seer-fish')?.imageUrl, `${h.base}${a.path}`);
  });

  test('a photo that is not ours is kept as given; broken photo lists are refused', async () => {
    const seer = await getProduct(h.seed.products.seer.id);
    const outside = 'https://images.example.com/seer.jpg';
    const ok = await savePage(seer.id, { ...pageBody(seer), imageUrls: [outside] });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.data.product.imageUrls, [outside]);

    const missing = await savePage(seer.id, { ...pageBody(seer), imageUrls: ['/media/c00000000000000000000000x.jpg'] });
    assert.equal(missing.status, 400);
    assert.equal(missing.data.error.code, 'PHOTO_NOT_FOUND');

    for (const imageUrls of [['ftp://example.com/a.jpg'], ['/etc/passwd'], ['javascript:alert(1)'], Array.from({ length: 9 }, (_, i) => `https://img.example.com/${i}.jpg`)]) {
      const res = await savePage(seer.id, { ...pageBody(seer), imageUrls });
      assert.equal(res.status, 400, JSON.stringify(imageUrls));
    }
  });
});

describe('saving the product page', () => {
  test('details, prices, a new size, a new cutting style and the order are saved together', async () => {
    const before = await getProduct(h.seed.products.seer.id, h.seed.shopA.id);
    assert.deepEqual(before.variants.map((v) => v.stock), [20, 10], 'stock for the chosen shop is shown on each size');
    const [v500, v1kg] = before.variants;
    const body = pageBody(before);
    body.name = 'Seer Fish (Vanjaram)';
    body.description = 'Firm, mildly sweet, perfect for fry';
    body.tags = ['vanjaram', 'king fish', 'neymeen'];
    body.catchNote = 'From Kasimedu at 5 am';
    body.variants = [
      { ...body.variants[1], price: 129900 }, // 1 kg first now, cheaper
      body.variants[0],
      { id: undefined as unknown as string, label: '2 kg', grossWeightG: 2000, netWeightG: 1640, pieces: '14-16 pcs', serves: 8, mrp: 309900, price: 259900, isActive: true },
    ];
    body.cutOptions = [...body.cutOptions, { id: undefined as unknown as string, name: 'Whole cleaned', description: null, yieldPercent: 90, extraPrice: 0, isDefault: false, isActive: true }];

    const res = await savePage(before.id, body, admin.accessToken, `?storeId=${h.seed.shopA.id}`);
    assert.equal(res.status, 200, JSON.stringify(res.data));
    const p = res.data.product;
    assert.equal(p.name, 'Seer Fish (Vanjaram)');
    assert.equal(p.slug, 'seer-fish', 'the web name does not change, so banner links keep working');
    assert.deepEqual(p.variants.map((v) => v.label), ['1 kg', '500 g', '2 kg']);
    assert.deepEqual(p.variants.map((v) => v.sortOrder), [0, 1, 2]);
    assert.equal(p.variants[0].id, v1kg.id);
    assert.equal(p.variants[1].id, v500.id);
    assert.equal(p.variants[0].price, 129900);
    assert.equal(p.variants[2].stock, 0, 'a new size starts sold out until stock is added');
    assert.equal(p.cutOptions.length, 4);

    const page = await h.call<{ product: { name: string; variants: { label: string; price: number }[]; cutOptions: { name: string }[] } }>(
      'GET',
      api('/catalog/products/seer-fish'),
    );
    assert.equal(page.data.product.name, 'Seer Fish (Vanjaram)');
    assert.deepEqual(page.data.product.variants.map((v) => v.label), ['1 kg', '500 g', '2 kg']);
    assert.equal(page.data.product.variants[0].price, 129900);
    assert.ok(page.data.product.cutOptions.some((c) => c.name === 'Whole cleaned'));
  });

  test('a hidden size disappears from the app but stays on the admin page', async () => {
    const p = await getProduct(h.seed.products.seer.id);
    const body = pageBody(p);
    body.variants = body.variants.map((v) => (v.label === '2 kg' ? { ...v, isActive: false } : v));
    assert.equal((await savePage(p.id, body)).status, 200);
    const page = await h.call<{ product: { variants: { label: string }[] } }>('GET', api('/catalog/products/seer-fish'));
    assert.ok(!page.data.product.variants.some((v) => v.label === '2 kg'));
    assert.ok((await getProduct(p.id)).variants.some((v) => v.label === '2 kg' && !v.isActive));
  });

  test('mistakes on the product page are refused and nothing is half saved', async () => {
    const p = await getProduct(h.seed.products.seer.id);
    const base = pageBody(p);
    const cases: [string, unknown, string][] = [
      ['price above MRP', { ...base, variants: base.variants.map((v, i) => (i === 0 ? { ...v, price: v.mrp + 100 } : v)) }, 'PRICE_ABOVE_MRP'],
      ['cleaned weight above weight', { ...base, variants: base.variants.map((v, i) => (i === 0 ? { ...v, netWeightG: v.grossWeightG + 1 } : v)) }, 'NET_ABOVE_GROSS'],
      ['two sizes with one name', { ...base, variants: [...base.variants, { label: base.variants[0].label.toUpperCase(), grossWeightG: 500, netWeightG: 400, mrp: 100, price: 90, isActive: true }] }, 'DUPLICATE_SIZE'],
      ['every size switched off', { ...base, variants: base.variants.map((v) => ({ ...v, isActive: false })) }, 'NO_ACTIVE_SIZE'],
      ['two default cutting styles', { ...base, cutOptions: base.cutOptions.map((c) => ({ ...c, isDefault: true })) }, 'TWO_DEFAULT_CUTS'],
      ['a size of another product', { ...base, variants: [...base.variants, { ...base.variants[0], id: h.seed.variants.sardine.id, label: 'Other' }] }, 'STALE_PRODUCT'],
      ['no sizes', { ...base, variants: [] }, 'VALIDATION_ERROR'],
      ['empty name', { ...base, name: ' ' }, 'VALIDATION_ERROR'],
      ['short description', { ...base, description: 'ok' }, 'VALIDATION_ERROR'],
      ['unknown type', { ...base, kind: 'WHALE' }, 'VALIDATION_ERROR'],
      ['negative price', { ...base, variants: base.variants.map((v, i) => (i === 0 ? { ...v, price: -5 } : v)) }, 'VALIDATION_ERROR'],
    ];
    for (const [name, body, code] of cases) {
      const res = await savePage(p.id, body);
      assert.equal(res.status, 400, `${name}: ${JSON.stringify(res.data)}`);
      assert.equal(res.data.error.code, code, name);
    }
    const unknownCategory = await savePage(p.id, { ...base, name: 'Should not be saved', categoryId: 'no-such-category' });
    assert.equal(unknownCategory.status, 400);
    assert.equal((await getProduct(p.id)).name, p.name, 'a refused save changes nothing');

    // a hidden product may have every size switched off
    const hidden = await savePage(p.id, { ...base, isActive: false, variants: base.variants.map((v) => ({ ...v, isActive: false })) });
    assert.equal(hidden.status, 200);
    assert.equal((await savePage(p.id, base)).status, 200, 'and is put back');

    assert.equal((await savePage('no-such-product', base)).status, 404);
    assert.equal((await savePage(p.id, base, manager.accessToken)).status, 403, 'a store manager cannot change products');
    assert.equal((await savePage(p.id, base, customer.accessToken)).status, 403);
  });

  test('a new product gets its web name from its name', async () => {
    const body = {
      name: 'King Fish Special',
      description: 'A test product made from the panel',
      kind: 'FISH',
      categoryId: h.seed.categories.fish.id,
      variants: [{ label: '500 g', grossWeightG: 500, netWeightG: 400, mrp: 30000, price: 25000 }],
    };
    const first = await h.call<{ product: { slug: string } }>('POST', api('/admin/products'), { token: admin.accessToken, body });
    assert.equal(first.status, 201, JSON.stringify(first.data));
    assert.equal(first.data.product.slug, 'king-fish-special');
    const second = await h.call<{ product: { slug: string } }>('POST', api('/admin/products'), { token: admin.accessToken, body });
    assert.equal(second.data.product.slug, 'king-fish-special-2', 'a second product with the same name gets its own web name');
    const tamil = await h.call<{ product: { slug: string } }>('POST', api('/admin/products'), { token: admin.accessToken, body: { ...body, name: 'வஞ்சிரம்' } });
    assert.equal(tamil.data.product.slug, 'product');
    const priceAboveMrp = await h.call<ApiError>('POST', api('/admin/products'), {
      token: admin.accessToken,
      body: { ...body, variants: [{ label: '500 g', grossWeightG: 500, netWeightG: 400, mrp: 20000, price: 25000 }] },
    });
    assert.equal(priceAboveMrp.status, 400);
    assert.equal(priceAboveMrp.data.error.code, 'PRICE_ABOVE_MRP');
  });

  test('the product list shows stock for the chosen shop', async () => {
    const res = await h.call<{ products: AdminProduct[] }>('GET', api(`/admin/products?storeId=${h.seed.shopA.id}`), { token: admin.accessToken });
    assert.equal(res.status, 200);
    const prawns = res.data.products.find((p) => p.id === h.seed.products.prawns.id);
    assert.equal(prawns?.variants[0].stock, 2);
    const noShop = await h.call<{ products: AdminProduct[] }>('GET', api('/admin/products'), { token: admin.accessToken });
    assert.equal(noShop.data.products[0].variants[0].stock, null);
    assert.equal((await h.call('GET', api('/admin/products/no-such-product'), { token: admin.accessToken })).status, 404);
  });
});

describe('updates change only what they send', () => {
  test('switching a coupon off keeps its conditions', async () => {
    const created = await h.call<{ coupon: { id: string } }>('POST', api('/admin/coupons'), {
      token: admin.accessToken,
      body: { code: 'KEEPME', title: '10% off', description: '10% off', discountType: 'PERCENT', discountValue: 10, maxDiscount: 10000, minOrderValue: 30000, perUserLimit: 2, firstOrderOnly: true },
    });
    assert.equal(created.status, 201);
    assert.equal((await h.call('PATCH', api(`/admin/coupons/${created.data.coupon.id}`), { token: admin.accessToken, body: { isActive: false } })).status, 200);
    const c = await h.prisma.coupon.findUniqueOrThrow({ where: { id: created.data.coupon.id } });
    assert.deepEqual([c.isActive, c.firstOrderOnly, c.minOrderValue, c.perUserLimit, c.maxDiscount], [false, true, 30000, 2, 10000]);
    const tooMuch = await h.call<ApiError>('PATCH', api(`/admin/coupons/${c.id}`), { token: admin.accessToken, body: { discountValue: 150 } });
    assert.equal(tooMuch.status, 400, 'a percent coupon cannot give more than 100%');
  });

  test('hiding a product keeps its highlights, search words and photos', async () => {
    const m = await photo();
    const id = h.seed.products.prawns.id;
    await h.prisma.product.update({ where: { id }, data: { isBestseller: true, isTodaysCatch: true, catchNote: 'Fresh', tags: ['eral'], imageUrls: [m.path], sortOrder: 7, source: 'SEA' } });
    assert.equal((await h.call('PATCH', api(`/admin/products/${id}`), { token: admin.accessToken, body: { isActive: false } })).status, 200);
    const p = await h.prisma.product.findUniqueOrThrow({ where: { id } });
    assert.deepEqual([p.isActive, p.isBestseller, p.isTodaysCatch, p.catchNote, p.tags, p.imageUrls, p.sortOrder, p.source], [false, true, true, 'Fresh', ['eral'], [m.path], 7, 'SEA']);
    await h.prisma.product.update({ where: { id }, data: { isActive: true } });
  });

  test('a price change keeps a hidden size hidden', async () => {
    const id = h.seed.variants.chicken.id;
    await h.prisma.productVariant.update({ where: { id }, data: { isActive: false, sortOrder: 4 } });
    const res = await h.call('PATCH', api(`/admin/variants/${id}`), { token: admin.accessToken, body: { price: 14000 } });
    assert.equal(res.status, 200);
    const v = await h.prisma.productVariant.findUniqueOrThrow({ where: { id } });
    assert.deepEqual([v.price, v.isActive, v.sortOrder], [14000, false, 4]);
    const above = await h.call<ApiError>('PATCH', api(`/admin/variants/${id}`), { token: admin.accessToken, body: { price: v.mrp + 1 } });
    assert.equal(above.data.error.code, 'PRICE_ABOVE_MRP');
    await h.prisma.productVariant.update({ where: { id }, data: { isActive: true } });
  });

  test('switching a banner off keeps its colours; renaming a hidden category keeps it hidden', async () => {
    const created = await h.call<{ banner: { id: string } }>('POST', api('/admin/banners'), {
      token: admin.accessToken,
      body: { title: 'Green week', bgColor: '#0E8A4F', textColor: '#111111', sortOrder: 5 },
    });
    await h.call('PATCH', api(`/admin/banners/${created.data.banner.id}`), { token: admin.accessToken, body: { isActive: false } });
    const b = await h.prisma.banner.findUniqueOrThrow({ where: { id: created.data.banner.id } });
    assert.deepEqual([b.isActive, b.bgColor, b.textColor, b.sortOrder], [false, '#0E8A4F', '#111111', 5]);

    const hidden = h.seed.categories.hidden.id;
    await h.call('PATCH', api(`/admin/categories/${hidden}`), { token: admin.accessToken, body: { name: 'Hidden Things' } });
    const c = await h.prisma.category.findUniqueOrThrow({ where: { id: hidden } });
    assert.deepEqual([c.name, c.isActive, c.sortOrder], ['Hidden Things', false, 3]);
  });

  test('editing an address name keeps its label', async () => {
    const created = await h.call<{ address: { id: string } }>('POST', api('/users/addresses'), { token: customer.accessToken, body: addressBody({ label: 'WORK' }) });
    assert.equal(created.status, 201);
    await h.call('PATCH', api(`/users/addresses/${created.data.address.id}`), { token: customer.accessToken, body: { name: 'New Name' } });
    const a = await h.prisma.address.findUniqueOrThrow({ where: { id: created.data.address.id } });
    assert.deepEqual([a.name, a.label], ['New Name', 'WORK']);
  });
});

describe('categories and banners', () => {
  test('the category list includes hidden ones and how many products each has', async () => {
    const res = await h.call<{ categories: { slug: string; isActive: boolean; _count: { products: number } }[] }>('GET', api('/admin/categories'), { token: admin.accessToken });
    assert.equal(res.status, 200);
    assert.ok(res.data.categories.some((c) => c.slug === 'hidden' && !c.isActive));
    assert.ok((res.data.categories.find((c) => c.slug === 'fish')?._count.products ?? 0) >= 2);
    assert.equal((await h.call('GET', api('/admin/categories'), { token: manager.accessToken })).status, 200, 'a store manager can see the list');
    assert.equal((await h.call('POST', api('/admin/categories'), { token: manager.accessToken, body: { name: 'Nope' } })).status, 403);
  });

  test('add a category with a photo, reorder, change and delete it', async () => {
    const m = await photo(800, 800);
    const created = await h.call<{ category: { id: string; slug: string; sortOrder: number } }>('POST', api('/admin/categories'), {
      token: admin.accessToken,
      body: { name: 'Crabs & Lobster', localName: 'நண்டு', imageUrl: m.path },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.category.slug, 'crabs-and-lobster');
    const id = created.data.category.id;

    const app = await h.call<{ categories: { id: string; imageUrl: string | null }[] }>('GET', api('/catalog/categories'));
    assert.equal(app.data.categories.find((c) => c.id === id)?.imageUrl, `${h.base}${m.path}`);

    const all = await h.call<{ categories: { id: string }[] }>('GET', api('/admin/categories'), { token: admin.accessToken });
    const reversed = all.data.categories.map((c) => c.id).reverse();
    assert.equal((await h.call('PUT', api('/admin/categories/order'), { token: admin.accessToken, body: { ids: reversed } })).status, 200);
    const after = await h.call<{ categories: { id: string }[] }>('GET', api('/admin/categories'), { token: admin.accessToken });
    assert.deepEqual(after.data.categories.map((c) => c.id), reversed);
    assert.equal((await h.call('PUT', api('/admin/categories/order'), { token: admin.accessToken, body: { ids: [...reversed, 'no-such-category'] } })).status, 400);

    assert.equal((await h.call('PATCH', api(`/admin/categories/${id}`), { token: admin.accessToken, body: { imageUrl: null } })).status, 200);
    assert.equal((await h.prisma.category.findUniqueOrThrow({ where: { id } })).imageUrl, null, 'the photo can be removed');
    assert.equal((await h.call('PATCH', api(`/admin/categories/${id}`), { token: admin.accessToken, body: { imageUrl: '/media/c00000000000000000000000x.jpg' } })).status, 400);

    const full = await h.call<ApiError>('DELETE', api(`/admin/categories/${h.seed.categories.fish.id}`), { token: admin.accessToken });
    assert.equal(full.status, 409, 'a category with products cannot be deleted');
    assert.match(full.data.error.message, /still has \d+ products/);
    assert.equal((await h.call('DELETE', api(`/admin/categories/${id}`), { token: admin.accessToken })).status, 200);
    assert.equal((await h.call('DELETE', api(`/admin/categories/${id}`), { token: admin.accessToken })).status, 404);
  });

  test('a banner photo shows on the home screen; banners can be reordered and deleted', async () => {
    const m = await photo(1260, 600);
    const created = await h.call<{ banner: { id: string } }>('POST', api('/admin/banners'), {
      token: admin.accessToken,
      body: { title: 'Fresh prawns', imageUrl: m.url, deeplink: 'category/fish' },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = created.data.banner.id;
    assert.equal((await h.prisma.banner.findUniqueOrThrow({ where: { id } })).imageUrl, m.path);
    const home = await h.call<{ banners: { id: string; imageUrl: string | null }[] }>('GET', api('/catalog/home'));
    assert.equal(home.data.banners.find((b) => b.id === id)?.imageUrl, `${h.base}${m.path}`);

    const list = await h.call<{ banners: { id: string }[] }>('GET', api('/admin/banners'), { token: admin.accessToken });
    const order = [id, ...list.data.banners.map((b) => b.id).filter((x) => x !== id)];
    assert.equal((await h.call('PUT', api('/admin/banners/order'), { token: admin.accessToken, body: { ids: order } })).status, 200);
    const after = await h.call<{ banners: { id: string }[] }>('GET', api('/admin/banners'), { token: admin.accessToken });
    assert.equal(after.data.banners[0].id, id);

    assert.equal((await h.call('DELETE', api(`/admin/banners/${id}`), { token: admin.accessToken })).status, 200);
    assert.equal((await h.call('PATCH', api(`/admin/banners/${id}`), { token: admin.accessToken, body: { isActive: true } })).status, 404);
    assert.equal((await h.call('DELETE', api(`/admin/banners/${id}`), { token: manager.accessToken })).status, 403);
  });
});

describe('dashboard', () => {
  test('sales for the last 14 days and this week’s best sellers', async () => {
    const empty = await h.call<{ trend: { date: string; orders: number; revenue: number }[]; topProducts: unknown[]; date: string }>(
      'GET',
      api(`/admin/dashboard?storeId=${h.seed.shopA.id}`),
      { token: admin.accessToken },
    );
    assert.equal(empty.status, 200);
    assert.equal(empty.data.trend.length, 14);
    assert.equal(empty.data.trend.at(-1)?.date, empty.data.date, 'today is the last day');
    const before = empty.data.trend.at(-1)!;

    const address = await h.call<{ address: { id: string } }>('POST', api('/users/addresses'), { token: customer.accessToken, body: addressBody() });
    const order = await h.call<{ order: { payable: number; walletUsed: number } }>('POST', api('/orders'), {
      token: customer.accessToken,
      body: {
        storeId: h.seed.shopA.id,
        addressId: address.data.address.id,
        items: [{ variantId: h.seed.variants.seer500.id, quantity: 2 }],
        useWallet: false,
        paymentMethod: 'COD',
        deliveryType: 'SCHEDULED',
        slotDate: tomorrowInIndia(),
        slotStart: '08:00',
      },
    });
    assert.equal(order.status, 201, JSON.stringify(order.data));

    const res = await h.call<{
      trend: { orders: number; revenue: number }[];
      topProducts: { productId: string; quantity: number; revenue: number; imageUrl: string | null }[];
    }>('GET', api(`/admin/dashboard?storeId=${h.seed.shopA.id}`), { token: admin.accessToken });
    const today = res.data.trend.at(-1)!;
    assert.equal(today.orders, before.orders + 1);
    assert.equal(today.revenue, before.revenue + order.data.order.payable + order.data.order.walletUsed);
    const top = res.data.topProducts.find((t) => t.productId === h.seed.products.seer.id);
    assert.ok(top, 'the product just sold is among the best sellers');
    assert.equal(top.quantity, 2);
    const managerView = await h.call('GET', api('/admin/dashboard'), { token: manager.accessToken });
    assert.equal(managerView.status, 200);
  });
});
