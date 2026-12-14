/**
 * The shop side: who may open the admin API, a store manager's view of only their shop, moving an order through
 * packing and delivery (and the moves that are not allowed), fair-weight refunds, stock updates with
 * "back in stock" alerts, catalog and offer management, wallet credits, referral rewards and the rider API.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { addressBody, startHarness, tomorrowInIndia, type ApiError, type Harness, type Session } from './support/harness';

let h: Harness;
let admin: Session;
let managerA: Session;
let managerNoStore: Session;
let riderA: Session;
let riderB: Session;
let customer: Session;
let addressId: string;
const api = (path: string) => `/api/v1${path}`;

type Order = { id: string; status: string; paymentStatus: string; payable: number; weightRefund: number; items: { id: string; grossWeightG: number; quantity: number; lineTotal: number }[] };

async function placeOrder(session: Session, address: string, items = [{ variantId: h.seed.variants.seer500.id, quantity: 1 }], paymentMethod = 'COD') {
  const res = await h.call<{ order: Order } & ApiError>('POST', api('/orders'), {
    token: session.accessToken,
    body: { storeId: h.seed.shopA.id, addressId: address, items, useWallet: false, paymentMethod, deliveryType: 'SCHEDULED', slotDate: tomorrowInIndia(), slotStart: '08:00' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return res.data.order;
}

async function setStatus(session: Session, orderId: string, status: string, extra: Record<string, unknown> = {}) {
  return h.call<{ order: Order } & ApiError>('PATCH', api(`/admin/orders/${orderId}/status`), { token: session.accessToken, body: { status, ...extra } });
}

before(async () => {
  h = await startHarness('admin');
  admin = await h.login('9000000101', { staffOnly: true });
  managerA = await h.login('9000000102', { staffOnly: true });
  managerNoStore = await h.login('9000000103', { staffOnly: true });
  riderA = await h.login('9000000104');
  riderB = await h.login('9000000105');
  customer = await h.login('9844000001');
  const address = await h.call<{ address: { id: string } }>('POST', api('/users/addresses'), { token: customer.accessToken, body: addressBody() });
  addressId = address.data.address.id;
}, { timeout: 60_000 });

after(async () => {
  await h?.close();
});

describe('access', () => {
  test('the admin website login refuses numbers that are not shop staff', async () => {
    const phone = '9844000099';
    await h.call('POST', api('/auth/otp/send'), { body: { phone } });
    const res = await h.call<ApiError>('POST', api('/auth/otp/verify'), { body: { phone, code: h.lastCode(phone), staffOnly: true } });
    assert.equal(res.status, 403);
    assert.equal(res.data.error.code, 'NOT_STAFF');
    assert.equal(await h.prisma.user.count({ where: { phone } }), 0, 'no account is created for a refused number');
  });

  test('guests, customers and riders cannot use the admin API', async () => {
    assert.equal((await h.call('GET', api('/admin/dashboard'))).status, 401);
    assert.equal((await h.call('GET', api('/admin/dashboard'), { token: customer.accessToken })).status, 403);
    assert.equal((await h.call('GET', api('/admin/dashboard'), { token: riderA.accessToken })).status, 403);
  });

  test('a store manager without a shop is told so', async () => {
    const res = await h.call<ApiError>('GET', api('/admin/dashboard'), { token: managerNoStore.accessToken });
    assert.equal(res.status, 403);
    assert.equal(res.data.error.message, 'No store assigned to this account');
  });

  test('staff lose access as soon as they are blocked or demoted', async () => {
    const phone = '9000000199';
    await h.prisma.user.create({ data: { phone, role: 'STORE_MANAGER', storeId: h.seed.shopA.id, referralCode: 'TBLOCK' } });
    const session = await h.login(phone, { staffOnly: true });
    assert.equal((await h.call('GET', api('/admin/dashboard'), { token: session.accessToken })).status, 200);
    await h.prisma.user.update({ where: { phone }, data: { role: 'CUSTOMER' } });
    assert.equal((await h.call('GET', api('/admin/dashboard'), { token: session.accessToken })).status, 403);
    await h.prisma.user.update({ where: { phone }, data: { role: 'STORE_MANAGER', isBlocked: true } });
    assert.equal((await h.call('GET', api('/admin/dashboard'), { token: session.accessToken })).status, 401);
  });

  test('ADMIN-only pages are closed to store managers', async () => {
    for (const path of ['/admin/coupons', '/admin/banners', '/admin/customers']) {
      assert.equal((await h.call('GET', api(path), { token: managerA.accessToken })).status, 403, path);
      assert.equal((await h.call('GET', api(path), { token: admin.accessToken })).status, 200, path);
    }
    const create = await h.call('POST', api('/admin/categories'), { token: managerA.accessToken, body: { slug: 'x', name: 'Xx' } });
    assert.equal(create.status, 403);
  });
});

describe('orders in the shop', () => {
  test('dashboard counts today’s orders and lists low stock', async () => {
    await placeOrder(customer, addressId);
    const res = await h.call<{ orders: number; revenue: number; openByStatus: Record<string, number>; lowStock: { product: string; quantity: number }[] }>('GET', api('/admin/dashboard'), {
      token: managerA.accessToken,
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.orders, 1);
    assert.equal(res.data.revenue, 69900);
    assert.equal(res.data.openByStatus.PLACED, 1);
    const low = res.data.lowStock.map((l) => l.product);
    assert.ok(low.includes('Sardine') && low.includes('Tiger Prawns'));
  });

  test('order list: filters, search and paging; bad filters are refused', async () => {
    const all = await h.call<{ orders: { orderNumber: string }[]; total: number }>('GET', api('/admin/orders?status=PLACED,CONFIRMED'), { token: managerA.accessToken });
    assert.equal(all.status, 200);
    assert.equal(all.data.total, 1);
    const number = all.data.orders[0].orderNumber;
    const found = await h.call<{ total: number }>('GET', api(`/admin/orders?search=${number.slice(-5)}`), { token: admin.accessToken });
    assert.equal(found.data.total, 1);
    const byPhone = await h.call<{ total: number }>('GET', api('/admin/orders?search=9844000001&sort=newest'), { token: admin.accessToken });
    assert.equal(byPhone.data.total, 1);
    const empty = await h.call<{ total: number }>('GET', api('/admin/orders?status='), { token: admin.accessToken });
    assert.equal(empty.status, 200, 'an empty status filter means all orders');
    const badStatus = await h.call<ApiError>('GET', api('/admin/orders?status=LOST'), { token: admin.accessToken });
    assert.equal(badStatus.status, 400, 'an unknown status is a validation error, not a server error');
    assert.equal((await h.call('GET', api('/admin/orders?sort=random'), { token: admin.accessToken })).status, 400);
    assert.equal((await h.call('GET', api('/admin/orders?limit=500'), { token: admin.accessToken })).status, 400);
  });

  test('a store manager only sees and changes orders of their own shop', async () => {
    const order = await placeOrder(customer, addressId);
    await h.prisma.order.update({ where: { id: order.id }, data: { storeId: h.seed.shopB.id } });
    const list = await h.call<{ orders: { id: string }[] }>('GET', api(`/admin/orders?storeId=${h.seed.shopB.id}`), { token: managerA.accessToken });
    assert.ok(!list.data.orders.some((o) => o.id === order.id), 'asking for another shop still shows only their own');
    assert.equal((await h.call('GET', api(`/admin/orders/${order.id}`), { token: managerA.accessToken })).status, 404);
    assert.equal((await setStatus(managerA, order.id, 'CONFIRMED')).status, 404);
    assert.equal((await h.call('GET', api(`/admin/orders/${order.id}`), { token: admin.accessToken })).status, 200, 'the admin sees every shop');
    await h.prisma.order.update({ where: { id: order.id }, data: { storeId: h.seed.shopA.id } });
    await setStatus(admin, order.id, 'CANCELLED', { note: 'Test clean-up' });
  });

  test('an order moves step by step to delivered; cash orders are then marked paid', async () => {
    const order = await placeOrder(customer, addressId);
    for (const status of ['CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      const res = await setStatus(managerA, order.id, status);
      assert.equal(res.status, 200, `${status}: ${JSON.stringify(res.data)}`);
      assert.equal(res.data.order.status, status);
    }
    const done = await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    assert.equal(done.paymentStatus, 'PAID');
    assert.ok(done.deliveredAt);
    const timeline = await h.call<{ order: { timeline: { done: boolean }[]; canReview: boolean } }>('GET', api(`/orders/${order.id}`), { token: customer.accessToken });
    assert.ok(timeline.data.order.timeline.every((t) => t.done));
    assert.equal(timeline.data.order.canReview, true);
  });

  test('skipping steps, going backwards and changing a finished order are refused', async () => {
    const order = await placeOrder(customer, addressId);
    const skip = await setStatus(managerA, order.id, 'DELIVERED');
    assert.equal(skip.status, 400);
    assert.equal(skip.data.error.code, 'INVALID_TRANSITION');
    await setStatus(managerA, order.id, 'PACKING');
    assert.equal((await setStatus(managerA, order.id, 'CONFIRMED')).status, 400);
    assert.equal((await setStatus(managerA, order.id, 'PLACED')).status, 400, 'PLACED is not a status the shop can set');
    assert.equal((await setStatus(managerA, order.id, 'LOST')).status, 400);
    await setStatus(managerA, order.id, 'OUT_FOR_DELIVERY');
    await setStatus(managerA, order.id, 'DELIVERED');
    const cancelDelivered = await setStatus(managerA, order.id, 'CANCELLED');
    assert.equal(cancelDelivered.status, 409);
    assert.equal((await setStatus(managerA, 'no-such-order', 'CONFIRMED')).status, 404);
  });

  test('the shop can cancel while packing; stock comes back', async () => {
    const stock = async () =>
      (await h.prisma.inventory.findUniqueOrThrow({ where: { storeId_variantId: { storeId: h.seed.shopA.id, variantId: h.seed.variants.seer1kg.id } } })).quantity;
    const before = await stock();
    const order = await placeOrder(customer, addressId, [{ variantId: h.seed.variants.seer1kg.id, quantity: 2 }]);
    await setStatus(managerA, order.id, 'PACKING');
    const res = await setStatus(managerA, order.id, 'CANCELLED', { note: 'Fish not fresh enough today' });
    assert.equal(res.status, 200);
    assert.equal(res.data.order.status, 'CANCELLED');
    assert.equal(await stock(), before);
  });
});

describe('fair weight', () => {
  test('a short item is refunded beyond the 2% tolerance; cash orders simply collect less', async () => {
    const order = await placeOrder(customer, addressId, [{ variantId: h.seed.variants.seer1kg.id, quantity: 1 }]);
    const item = order.items[0];
    const within = await h.call<{ refund: number }>('PATCH', api(`/admin/orders/${order.id}/items/${item.id}/weight`), {
      token: managerA.accessToken,
      body: { actualWeightG: 985 },
    });
    assert.equal(within.status, 200);
    assert.equal(within.data.refund, 0, '15 g short of 1 kg is inside the tolerance');
    const again = await h.call<ApiError>('PATCH', api(`/admin/orders/${order.id}/items/${item.id}/weight`), { token: managerA.accessToken, body: { actualWeightG: 900 } });
    assert.equal(again.status, 409);

    const second = await placeOrder(customer, addressId, [{ variantId: h.seed.variants.seer1kg.id, quantity: 1 }]);
    const short = await h.call<{ refund: number; order: Order }>('PATCH', api(`/admin/orders/${second.id}/items/${second.items[0].id}/weight`), {
      token: managerA.accessToken,
      body: { actualWeightG: 900 },
    });
    assert.equal(short.data.refund, 13490, '10% short refunds 10% of ₹1,349');
    assert.equal(short.data.order.payable, 134900 - 13490);
  });

  test('a paid order gets the refund in the wallet', async () => {
    await h.prisma.user.update({ where: { id: customer.user.id }, data: { walletBalance: 0 } });
    const order = await placeOrder(customer, addressId, [{ variantId: h.seed.variants.seer1kg.id, quantity: 1 }]);
    await h.prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'PAID' } });
    const res = await h.call<{ refund: number }>('PATCH', api(`/admin/orders/${order.id}/items/${order.items[0].id}/weight`), {
      token: managerA.accessToken,
      body: { actualWeightG: 800 },
    });
    assert.equal(res.data.refund, 26980);
    assert.equal((await h.prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } })).walletBalance, 26980);
  });

  test('weights are refused after dispatch, for unknown items and for silly values', async () => {
    const order = await placeOrder(customer, addressId);
    for (const actualWeightG of [0, -5, 1.5, 200_000]) {
      const res = await h.call('PATCH', api(`/admin/orders/${order.id}/items/${order.items[0].id}/weight`), { token: managerA.accessToken, body: { actualWeightG } });
      assert.equal(res.status, 400, String(actualWeightG));
    }
    assert.equal((await h.call('PATCH', api(`/admin/orders/${order.id}/items/no-such-item/weight`), { token: managerA.accessToken, body: { actualWeightG: 500 } })).status, 404);
    await setStatus(managerA, order.id, 'PACKING');
    await setStatus(managerA, order.id, 'OUT_FOR_DELIVERY');
    const late = await h.call<ApiError>('PATCH', api(`/admin/orders/${order.id}/items/${order.items[0].id}/weight`), { token: managerA.accessToken, body: { actualWeightG: 400 } });
    assert.equal(late.status, 400);
    assert.match(late.data.error.message, /before the order leaves the store/);
  });
});

describe('stock', () => {
  test('stock list for the manager’s shop; an admin must say which shop', async () => {
    const mine = await h.call<{ storeId: string; items: { variantId: string; quantity: number }[] }>('GET', api('/admin/inventory'), { token: managerA.accessToken });
    assert.equal(mine.data.storeId, h.seed.shopA.id);
    assert.ok(mine.data.items.length >= 5);
    assert.equal((await h.call('GET', api('/admin/inventory'), { token: admin.accessToken })).status, 400);
    assert.equal((await h.call('GET', api(`/admin/inventory?storeId=${h.seed.shopB.id}`), { token: admin.accessToken })).status, 200);
  });

  test('restocking a sold-out item tells the customers who asked', async () => {
    await h.call('POST', api(`/catalog/products/${h.seed.products.sardine.id}/notify-me`), { token: customer.accessToken, body: { storeId: h.seed.shopA.id } });
    const res = await h.call('PUT', api('/admin/inventory'), { token: managerA.accessToken, body: { items: [{ variantId: h.seed.variants.sardine.id, quantity: 15 }] } });
    assert.equal(res.status, 200);
    let alert = await h.prisma.stockAlert.findFirstOrThrow({ where: { userId: customer.user.id } });
    for (let i = 0; i < 20 && !alert.notifiedAt; i++) {
      await new Promise((r) => setTimeout(r, 50));
      alert = await h.prisma.stockAlert.findFirstOrThrow({ where: { userId: customer.user.id } });
    }
    assert.ok(alert.notifiedAt, 'the alert is marked as sent');
    for (let i = 0; i < 20 && !(await h.prisma.notification.count({ where: { userId: customer.user.id, title: { startsWith: 'Back in stock' } } })); i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(await h.prisma.notification.count({ where: { userId: customer.user.id, title: { startsWith: 'Back in stock' } } }), 1);
  });

  test('stock updates are checked', async () => {
    const bad: unknown[] = [
      { items: [] },
      { items: [{ variantId: h.seed.variants.sardine.id, quantity: -1 }] },
      { items: [{ variantId: h.seed.variants.sardine.id, quantity: 2.5 }] },
      { items: [{ variantId: h.seed.variants.sardine.id, quantity: 10_001 }] },
    ];
    for (const body of bad) assert.equal((await h.call('PUT', api('/admin/inventory'), { token: managerA.accessToken, body })).status, 400, JSON.stringify(body));
    const unknown = await h.call<ApiError>('PUT', api('/admin/inventory'), { token: managerA.accessToken, body: { items: [{ variantId: 'no-such-variant', quantity: 5 }] } });
    assert.equal(unknown.status, 400, 'an unknown product size is refused, not a server error');
  });
});

describe('riders', () => {
  test('assigning a rider: only riders of that shop, only open orders', async () => {
    const order = await placeOrder(customer, addressId);
    const notRider = await h.call('POST', api(`/admin/orders/${order.id}/assign`), { token: managerA.accessToken, body: { deliveryPartnerId: customer.user.id } });
    assert.equal(notRider.status, 404);
    const otherShop = await h.call<ApiError>('POST', api(`/admin/orders/${order.id}/assign`), { token: managerA.accessToken, body: { deliveryPartnerId: riderB.user.id } });
    assert.equal(otherShop.status, 400, "a rider from another shop can't take this order");
    const ok = await h.call('POST', api(`/admin/orders/${order.id}/assign`), { token: managerA.accessToken, body: { deliveryPartnerId: riderA.user.id } });
    assert.equal(ok.status, 200);
    const partners = await h.call<{ partners: { id: string }[] }>('GET', api('/admin/delivery-partners'), { token: managerA.accessToken });
    assert.deepEqual(partners.data.partners.map((p) => p.id), [riderA.user.id]);

    const delivered = await placeOrder(customer, addressId);
    for (const s of ['PACKING', 'OUT_FOR_DELIVERY', 'DELIVERED']) await setStatus(managerA, delivered.id, s);
    const late = await h.call<ApiError>('POST', api(`/admin/orders/${delivered.id}/assign`), { token: managerA.accessToken, body: { deliveryPartnerId: riderA.user.id } });
    assert.equal(late.status, 400, 'finished orders cannot get a rider');
  });

  test('the rider app: own orders only, pick up then deliver', async () => {
    const order = await placeOrder(customer, addressId);
    await h.call('POST', api(`/admin/orders/${order.id}/assign`), { token: managerA.accessToken, body: { deliveryPartnerId: riderA.user.id } });
    assert.equal((await h.call('GET', api('/delivery/orders'), { token: customer.accessToken })).status, 403);
    const early = await h.call<ApiError>('POST', api(`/delivery/orders/${order.id}/picked-up`), { token: riderA.accessToken });
    assert.equal(early.status, 400, 'cannot pick up before packing');
    await setStatus(managerA, order.id, 'PACKING');
    const list = await h.call<{ orders: { id: string }[] }>('GET', api('/delivery/orders'), { token: riderA.accessToken });
    assert.ok(list.data.orders.some((o) => o.id === order.id));
    assert.equal((await h.call('POST', api(`/delivery/orders/${order.id}/picked-up`), { token: riderB.accessToken })).status, 404);
    assert.equal((await h.call('POST', api(`/delivery/orders/${order.id}/picked-up`), { token: riderA.accessToken })).status, 200);
    const done = await h.call<{ order: { status: string; paymentStatus: string } }>('POST', api(`/delivery/orders/${order.id}/delivered`), { token: riderA.accessToken });
    assert.equal(done.data.order.status, 'DELIVERED');
    assert.equal(done.data.order.paymentStatus, 'PAID');
    assert.equal((await h.call('POST', api(`/delivery/orders/${order.id}/delivered`), { token: riderA.accessToken })).status, 400);
  });
});

describe('referral reward', () => {
  test('both friends get wallet money when the invited friend’s first order is delivered (only once)', async () => {
    const friend = await h.login('9844000002', { referralCode: customer.user.referralCode });
    const friendAddress = await h.call<{ address: { id: string } }>('POST', api('/users/addresses'), { token: friend.accessToken, body: addressBody() });
    const before = (await h.prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } })).walletBalance;
    const deliver = async () => {
      const order = await placeOrder(friend, friendAddress.data.address.id);
      for (const s of ['PACKING', 'OUT_FOR_DELIVERY', 'DELIVERED']) await setStatus(managerA, order.id, s);
    };
    await deliver();
    assert.equal((await h.prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } })).walletBalance, before + 10000);
    assert.equal((await h.prisma.user.findUniqueOrThrow({ where: { id: friend.user.id } })).walletBalance, 10000);
    await deliver();
    assert.equal((await h.prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } })).walletBalance, before + 10000, 'no reward for the second order');
  });
});

describe('catalog, offers and customers (admin)', () => {
  const product = () => ({
    slug: 'new-fish',
    name: 'New Fish',
    description: 'A new fish for testing',
    kind: 'FISH',
    source: 'SEA',
    categoryId: h.seed.categories.fish.id,
    variants: [{ label: '500 g', grossWeightG: 500, netWeightG: 400, mrp: 30000, price: 25000 }],
    cutOptions: [{ name: 'Curry cut', yieldPercent: 80, isDefault: true }],
  });

  test('add a product with sizes and cuts; it shows up in the shop', async () => {
    const res = await h.call<{ product: { id: string } }>('POST', api('/admin/products'), { token: admin.accessToken, body: product() });
    assert.equal(res.status, 201);
    const page = await h.call('GET', api('/catalog/products/new-fish'));
    assert.equal(page.status, 200);
    const off = await h.call('PATCH', api(`/admin/products/${res.data.product.id}`), { token: admin.accessToken, body: { isActive: false } });
    assert.equal(off.status, 200);
    assert.equal((await h.call('GET', api('/catalog/products/new-fish'))).status, 404, 'a switched-off product disappears at once');
  });

  test('product mistakes are refused with clear errors', async () => {
    const duplicate = await h.call<ApiError>('POST', api('/admin/products'), { token: admin.accessToken, body: product() });
    assert.equal(duplicate.status, 409);
    const cases: Record<string, unknown>[] = [
      { slug: 'Bad Slug' },
      { variants: [] },
      { kind: 'WHALE' },
      { imageUrls: ['not a url'] },
      { variants: [{ label: '500 g', grossWeightG: 500, netWeightG: 400, mrp: 30000, price: -1 }] },
    ];
    for (const override of cases) {
      const res = await h.call('POST', api('/admin/products'), { token: admin.accessToken, body: { ...product(), slug: 'other-fish', ...override } });
      assert.equal(res.status, 400, JSON.stringify(override));
    }
    const noCategory = await h.call<ApiError>('POST', api('/admin/products'), { token: admin.accessToken, body: { ...product(), slug: 'orphan-fish', categoryId: 'no-such-category' } });
    assert.equal(noCategory.status, 400, 'an unknown category is refused, not a server error');
    assert.equal((await h.call('PATCH', api('/admin/products/no-such-product'), { token: admin.accessToken, body: { name: 'Xx' } })).status, 404);
    assert.equal((await h.call('POST', api('/admin/products/no-such-product/variants'), { token: admin.accessToken, body: { label: '1 kg', grossWeightG: 1000, netWeightG: 800, mrp: 2, price: 1 } })).status, 400);
    assert.equal((await h.call('POST', api('/admin/products'), { token: managerA.accessToken, body: { ...product(), slug: 'manager-fish' } })).status, 403);
  });

  test('coupons and banners: create, duplicate code refused, switch off', async () => {
    const coupon = { code: 'TEST50', title: '₹50 off', description: 'Test', discountType: 'FLAT', discountValue: 5000 };
    const created = await h.call<{ coupon: { id: string } }>('POST', api('/admin/coupons'), { token: admin.accessToken, body: coupon });
    assert.equal(created.status, 201);
    assert.equal((await h.call('POST', api('/admin/coupons'), { token: admin.accessToken, body: coupon })).status, 409);
    assert.equal((await h.call('POST', api('/admin/coupons'), { token: admin.accessToken, body: { ...coupon, code: 'lower' } })).status, 400);
    assert.equal((await h.call('PATCH', api(`/admin/coupons/${created.data.coupon.id}`), { token: admin.accessToken, body: { isActive: false } })).status, 200);
    const live = await h.call<{ coupons: { code: string }[] }>('GET', api('/cart/coupons'));
    assert.ok(!live.data.coupons.some((c) => c.code === 'TEST50'));

    const banner = await h.call('POST', api('/admin/banners'), { token: admin.accessToken, body: { title: 'Prawn week', deeplink: 'category/fish' } });
    assert.equal(banner.status, 201);
    assert.equal((await h.call('POST', api('/admin/banners'), { token: admin.accessToken, body: { title: 'X' } })).status, 400);
  });

  test('customers list, search and wallet credit', async () => {
    const list = await h.call<{ customers: { id: string; phone: string }[]; total: number }>('GET', api('/admin/customers?search=98440000'), { token: admin.accessToken });
    assert.ok(list.data.total >= 2);
    assert.ok(list.data.customers.every((c) => c.phone.startsWith('98440000')));
    const before = (await h.prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } })).walletBalance;
    const credit = await h.call('POST', api(`/admin/customers/${customer.user.id}/wallet-credit`), { token: admin.accessToken, body: { amount: 5000, reason: 'Sorry for the delay' } });
    assert.equal(credit.status, 200);
    assert.equal((await h.prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } })).walletBalance, before + 5000);
    assert.equal((await h.call('POST', api(`/admin/customers/${customer.user.id}/wallet-credit`), { token: admin.accessToken, body: { amount: 0, reason: 'Nothing' } })).status, 400);
    assert.equal((await h.call('POST', api('/admin/customers/no-such-user/wallet-credit'), { token: admin.accessToken, body: { amount: 100, reason: 'Ghost' } })).status, 404);
  });
});
