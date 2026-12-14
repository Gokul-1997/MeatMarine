/**
 * A customer's whole journey after logging in: profile, addresses, placing orders (cash, online, wallet),
 * paying, cancelling, rating, re-ordering, wallet, referrals and notifications – plus every way each step
 * can be refused (other people's data, outside the area, full slots, stock, price changes, bad input).
 */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { addressBody, POINTS, startHarness, tomorrowInIndia, type ApiError, type Harness, type Session } from './support/harness';

let h: Harness;
let alice: Session;
let bob: Session;
let aliceAddressId: string;
const api = (path: string) => `/api/v1${path}`;

interface Order {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  payable: number;
  walletUsed: number;
  couponCode: string | null;
  couponDiscount: number;
  deliveryFee: number;
  slotDate: string | null;
  slotStart: string | null;
  canCancel: boolean;
  canReview: boolean;
  canRetryPayment: boolean;
  timeline: { status: string; done: boolean }[];
  items: { id: string; productName: string; quantity: number }[];
}
interface Placed {
  order: Order;
  payment: { gatewayOrderId: string; amount: number; mock: boolean } | null;
}

const slot = (start = '06:00') => ({ deliveryType: 'SCHEDULED', slotDate: tomorrowInIndia(), slotStart: start });

function orderBody(overrides: Record<string, unknown> = {}) {
  return {
    storeId: h.seed.shopA.id,
    addressId: aliceAddressId,
    items: [{ variantId: h.seed.variants.seer500.id, cutOptionId: h.seed.cuts.steaks.id, quantity: 1 }],
    useWallet: false,
    paymentMethod: 'COD',
    ...slot(),
    ...overrides,
  };
}

async function place(session: Session, overrides: Record<string, unknown> = {}) {
  return h.call<Placed & ApiError>('POST', api('/orders'), { token: session.accessToken, body: orderBody(overrides) });
}

async function stock(variantId: string) {
  return (await h.prisma.inventory.findUniqueOrThrow({ where: { storeId_variantId: { storeId: h.seed.shopA.id, variantId } } })).quantity;
}

before(async () => {
  h = await startHarness('orders');
  alice = await h.login('9833000001');
  bob = await h.login('9833000002');
}, { timeout: 60_000 });

after(async () => {
  await h?.close();
});

describe('sessions', () => {
  test('protected pages need a login', async () => {
    for (const path of ['/users/me', '/users/addresses', '/orders', '/users/wallet']) {
      const res = await h.call<ApiError>('GET', api(path));
      assert.equal(res.status, 401, path);
      assert.equal(res.data.error.code, 'UNAUTHORIZED');
    }
  });

  test('a forged or garbled token is refused', async () => {
    const forged = await h.call<ApiError>('GET', api('/users/me'), { token: `${alice.accessToken.slice(0, -4)}abcd` });
    assert.equal(forged.status, 401);
    const garbled = await h.call<ApiError>('GET', api('/users/me'), { token: 'abc.def.ghi' });
    assert.equal(garbled.status, 401);
    assert.equal(garbled.data.error.message, 'Session expired, please login again');
  });

  test('invalid phone numbers are refused before any SMS', async () => {
    for (const phone of ['12345', '5876500000', '98765000001', 'abcdefghij']) {
      const res = await h.call<ApiError>('POST', api('/auth/otp/send'), { body: { phone } });
      assert.equal(res.status, 400, phone);
    }
  });

  test('a wrong code is refused and counts down the attempts', async () => {
    const phone = '9833000099';
    await h.call('POST', api('/auth/otp/send'), { body: { phone } });
    const code = h.lastCode(phone);
    const wrong = `${(Number(code[0]) + 1) % 10}${code.slice(1)}`;
    const res = await h.call<ApiError>('POST', api('/auth/otp/verify'), { body: { phone, code: wrong } });
    assert.equal(res.status, 400);
    assert.equal(res.data.error.code, 'OTP_INVALID');
    assert.deepEqual(res.data.error.details, { attemptsLeft: 4 });
    const ok = await h.call<Session>('POST', api('/auth/otp/verify'), { body: { phone, code } });
    assert.equal(ok.status, 200, 'the right code still works after one mistake');
  });

  test('a blocked customer cannot log in or refresh', async () => {
    const phone = '9833000098';
    const session = await h.login(phone);
    await h.prisma.user.update({ where: { phone }, data: { isBlocked: true } });
    const refresh = await h.call<ApiError>('POST', api('/auth/refresh'), { body: { refreshToken: session.refreshToken } });
    assert.equal(refresh.status, 401);
    await h.prisma.otpRequest.updateMany({ where: { phone }, data: { createdAt: new Date(Date.now() - 31_000) } });
    await h.call('POST', api('/auth/otp/send'), { body: { phone } });
    const login = await h.call<ApiError>('POST', api('/auth/otp/verify'), { body: { phone, code: h.lastCode(phone) } });
    assert.equal(login.status, 403);
    assert.equal(login.data.error.code, 'BLOCKED');
  });
});

describe('profile', () => {
  test('a new customer can save a name and email, and clear the email', async () => {
    const me = await h.call<{ user: { phone: string; name: string | null } }>('GET', api('/users/me'), { token: alice.accessToken });
    assert.equal(me.data.user.phone, '9833000001');
    const saved = await h.call<{ user: { name: string; email: string | null } }>('PATCH', api('/users/me'), {
      token: alice.accessToken,
      body: { name: '  Alice  ', email: 'alice@example.com' },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.user.name, 'Alice');
    const cleared = await h.call<{ user: { email: string | null } }>('PATCH', api('/users/me'), { token: alice.accessToken, body: { email: '' } });
    assert.equal(cleared.status, 200);
  });

  test('profile input is checked', async () => {
    for (const body of [{ name: 'A' }, { name: 'x'.repeat(81) }, { email: 'not-an-email' }]) {
      const res = await h.call<ApiError>('PATCH', api('/users/me'), { token: alice.accessToken, body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });

  test('push token can be saved and cleared', async () => {
    assert.equal((await h.call('PUT', api('/users/me/push-token'), { token: alice.accessToken, body: { token: 'ExponentPushToken[test]' } })).status, 200);
    assert.equal((await h.call('PUT', api('/users/me/push-token'), { token: alice.accessToken, body: { token: null } })).status, 200);
  });
});

describe('addresses', () => {
  test('the first address becomes the default; a second can take over', async () => {
    const first = await h.call<{ address: { id: string; isDefault: boolean } }>('POST', api('/users/addresses'), { token: alice.accessToken, body: addressBody() });
    assert.equal(first.status, 201);
    assert.equal(first.data.address.isDefault, true);
    aliceAddressId = first.data.address.id;

    const second = await h.call<{ address: { id: string; isDefault: boolean } }>('POST', api('/users/addresses'), {
      token: alice.accessToken,
      body: addressBody({ label: 'WORK', line1: '5 Office Road', phone: '+91 98765 00001' }),
    });
    assert.equal(second.data.address.isDefault, false);
    const promoted = await h.call('PATCH', api(`/users/addresses/${second.data.address.id}`), { token: alice.accessToken, body: { isDefault: true } });
    assert.equal(promoted.status, 200);
    const list = await h.call<{ addresses: { id: string; isDefault: boolean }[] }>('GET', api('/users/addresses'), { token: alice.accessToken });
    assert.equal(list.data.addresses.filter((a) => a.isDefault).length, 1);
    assert.equal(list.data.addresses[0].id, second.data.address.id, 'the default address is listed first');

    const removed = await h.call('DELETE', api(`/users/addresses/${second.data.address.id}`), { token: alice.accessToken });
    assert.equal(removed.status, 200);
    const after = await h.call<{ addresses: { id: string }[] }>('GET', api('/users/addresses'), { token: alice.accessToken });
    assert.deepEqual(after.data.addresses.map((a) => a.id), [aliceAddressId]);
  });

  test('address input is checked field by field', async () => {
    const bad: Record<string, unknown>[] = [
      { pincode: '6000' },
      { phone: '12345' },
      { name: 'A' },
      { line1: 'ab' },
      { lat: 200 },
      { label: 'PALACE' },
    ];
    for (const override of bad) {
      const res = await h.call<ApiError>('POST', api('/users/addresses'), { token: alice.accessToken, body: addressBody(override) });
      assert.equal(res.status, 400, JSON.stringify(override));
      assert.equal(res.data.error.code, 'VALIDATION_ERROR');
    }
  });

  test("nobody can see, change or delete someone else's address", async () => {
    const list = await h.call<{ addresses: unknown[] }>('GET', api('/users/addresses'), { token: bob.accessToken });
    assert.deepEqual(list.data.addresses, []);
    assert.equal((await h.call('PATCH', api(`/users/addresses/${aliceAddressId}`), { token: bob.accessToken, body: { name: 'Bob' } })).status, 404);
    assert.equal((await h.call('DELETE', api(`/users/addresses/${aliceAddressId}`), { token: bob.accessToken })).status, 404);
  });
});

describe('placing orders', () => {
  test('cash on delivery: placed, stock reserved, slot booked, notification saved', async () => {
    const before = await stock(h.seed.variants.seer500.id);
    const res = await place(alice);
    assert.equal(res.status, 201, JSON.stringify(res.data));
    const { order, payment } = res.data;
    assert.equal(payment, null);
    assert.equal(order.status, 'PLACED');
    assert.equal(order.paymentMethod, 'COD');
    assert.equal(order.paymentStatus, 'PENDING');
    assert.equal(order.payable, 69900);
    assert.equal(order.slotDate, tomorrowInIndia());
    assert.equal(order.canCancel, true);
    assert.match(order.orderNumber, /^MM\d{11}$/);
    assert.equal(order.timeline[0].done, true);
    assert.equal(await stock(h.seed.variants.seer500.id), before - 1);
    // the notification is written in the background
    for (let i = 0; i < 20 && !(await h.prisma.notification.count({ where: { userId: alice.user.id } })); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(await h.prisma.notification.count({ where: { userId: alice.user.id } }));
  });

  test('order list and order page; other customers cannot open it', async () => {
    const list = await h.call<{ orders: { id: string; itemCount: number; statusLabel: string }[]; total: number }>('GET', api('/orders'), { token: alice.accessToken });
    assert.equal(list.status, 200);
    assert.equal(list.data.total, 1);
    assert.equal(list.data.orders[0].statusLabel, 'Order placed');
    const id = list.data.orders[0].id;
    assert.equal((await h.call('GET', api(`/orders/${id}`), { token: alice.accessToken })).status, 200);
    assert.equal((await h.call('GET', api(`/orders/${id}`), { token: bob.accessToken })).status, 404);
    assert.equal((await h.call('GET', api('/orders/no-such-order'), { token: alice.accessToken })).status, 404);
    assert.equal((await h.call('GET', api('/orders?page=0'), { token: alice.accessToken })).status, 400);
  });

  test('a coupon is redeemed once; the first-order coupon is refused afterwards', async () => {
    // Alice already has an order, so WELCOME100 (first order only) is refused …
    const refused = await place(alice, { couponCode: 'WELCOME100' });
    assert.equal(refused.status, 400);
    assert.equal(refused.data.error.code, 'COUPON_INVALID');
    assert.equal(refused.data.error.message, 'This coupon is valid only on your first order');
    // … but FRESH10 works and is recorded
    const ok = await place(alice, { couponCode: 'FRESH10' });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.order.couponCode, 'FRESH10');
    assert.equal(ok.data.order.couponDiscount, 6900);
    const again = await place(alice, { couponCode: 'FRESH10' });
    assert.equal(again.status, 400);
    assert.equal(again.data.error.message, 'You have already used this coupon');
    const unknown = await place(alice, { couponCode: 'NOPE' });
    assert.equal(unknown.data.error.code, 'COUPON_INVALID');
  });

  test('prices changed since the cart was shown: refused with PRICE_CHANGED', async () => {
    const res = await place(alice, { expectedPayable: 1 });
    assert.equal(res.status, 409);
    assert.equal(res.data.error.code, 'PRICE_CHANGED');
  });

  test('an address outside the delivery area is refused', async () => {
    const far = await h.call<{ address: { id: string } }>('POST', api('/users/addresses'), {
      token: alice.accessToken,
      body: addressBody({ ...POINTS.outside, pincode: '560001', isDefault: false }),
    });
    const res = await place(alice, { addressId: far.data.address.id });
    assert.equal(res.status, 400);
    assert.equal(res.data.error.code, 'NOT_SERVICEABLE');
  });

  test("someone else's or a deleted address is refused", async () => {
    assert.equal((await place(bob)).status, 404);
    const temp = await h.call<{ address: { id: string } }>('POST', api('/users/addresses'), { token: alice.accessToken, body: addressBody({ isDefault: false }) });
    await h.call('DELETE', api(`/users/addresses/${temp.data.address.id}`), { token: alice.accessToken });
    assert.equal((await place(alice, { addressId: temp.data.address.id })).status, 404);
  });

  test('slot problems: missing, unknown, in the past and full', async () => {
    const missing = await place(alice, { slotDate: null, slotStart: null });
    assert.equal(missing.status, 400);
    assert.equal(missing.data.error.message, 'Please choose a delivery slot');
    const unknown = await place(alice, { slotStart: '03:00' });
    assert.equal(unknown.data.error.message, 'Selected delivery slot is invalid');
    const pastDay = await place(alice, { slotDate: '2020-01-01' });
    assert.equal(pastDay.status, 400);
    const badFormat = await place(alice, { slotDate: 'tomorrow' });
    assert.equal(badFormat.data.error.code, 'VALIDATION_ERROR');
    // the 18:00 slot takes one order
    assert.equal((await place(alice, slot('18:00'))).status, 201);
    const full = await place(alice, slot('18:00'));
    assert.equal(full.status, 400);
    assert.equal(full.data.error.code, 'SLOT_FULL');
  });

  test('express: placed when the shop can make it, refused with a clear message when it cannot', async () => {
    const opts = await h.call<{ express: { available: boolean } }>('GET', api(`/stores/${h.seed.shopA.id}/slots`));
    const res = await place(alice, { deliveryType: 'EXPRESS', slotDate: null, slotStart: null });
    if (opts.data.express.available) {
      assert.equal(res.status, 201);
      assert.equal(res.data.order.deliveryFee, 2900);
    } else {
      assert.equal(res.status, 400);
      assert.match(res.data.error.message, /Express delivery is not available/);
    }
    await h.prisma.store.update({ where: { id: h.seed.shopA.id }, data: { expressEnabled: false } });
    const off = await place(alice, { deliveryType: 'EXPRESS', slotDate: null, slotStart: null });
    assert.equal(off.status, 400);
    assert.match(off.data.error.message, /Express delivery is not available/);
    await h.prisma.store.update({ where: { id: h.seed.shopA.id }, data: { expressEnabled: true } });
  });

  test('stock problems are refused and nothing is reserved', async () => {
    const before = await stock(h.seed.variants.prawns.id);
    const tooMany = await place(alice, { items: [{ variantId: h.seed.variants.prawns.id, quantity: 3 }] });
    assert.equal(tooMany.status, 400);
    assert.equal(tooMany.data.error.code, 'CART_INVALID');
    const soldOut = await place(alice, { items: [{ variantId: h.seed.variants.sardine.id, quantity: 1 }] });
    assert.equal(soldOut.data.error.code, 'CART_INVALID');
    assert.equal(await stock(h.seed.variants.prawns.id), before);
  });

  test('below the minimum order value is refused', async () => {
    const res = await place(alice, { items: [{ variantId: h.seed.variants.chicken.id, quantity: 1 }] });
    assert.equal(res.status, 400);
    assert.match(res.data.error.message, /Minimum order value/);
  });

  test('the last pieces cannot be sold twice when two customers order at once', async () => {
    await h.prisma.inventory.update({ where: { storeId_variantId: { storeId: h.seed.shopA.id, variantId: h.seed.variants.prawns.id } }, data: { quantity: 2 } });
    const carol = await h.login('9833000003');
    const carolAddress = await h.call<{ address: { id: string } }>('POST', api('/users/addresses'), { token: carol.accessToken, body: addressBody() });
    const items = [{ variantId: h.seed.variants.prawns.id, quantity: 2 }];
    const results = await Promise.all([
      place(alice, { items }),
      h.call<Placed & ApiError>('POST', api('/orders'), { token: carol.accessToken, body: orderBody({ addressId: carolAddress.data.address.id, items }) }),
    ]);
    const won = results.filter((r) => r.status === 201);
    const lost = results.filter((r) => r.status !== 201);
    assert.equal(won.length, 1, 'exactly one customer gets the last pieces');
    // refused either before reserving (stock already gone) or while reserving (both raced)
    assert.ok(['CART_INVALID', 'OUT_OF_STOCK'].includes(lost[0].data.error.code), JSON.stringify(lost[0].data));
    assert.equal(await stock(h.seed.variants.prawns.id), 0, 'never below zero');
  });

  test('order input is checked', async () => {
    const bad: Record<string, unknown>[] = [
      { paymentMethod: 'CHEQUE' },
      { items: [] },
      { deliveryType: undefined },
      { instructions: 'x'.repeat(301) },
      { storeId: '' },
    ];
    for (const override of bad) {
      const res = await place(alice, override);
      assert.equal(res.status, 400, JSON.stringify(override));
    }
    const closedShop = await place(alice, { storeId: 'no-such-shop' });
    assert.equal(closedShop.status, 404);
  });
});

describe('online payment (simulated gateway)', () => {
  let pending: Placed;

  test('online orders wait for payment with a gateway order', async () => {
    const res = await place(alice, { paymentMethod: 'RAZORPAY' });
    assert.equal(res.status, 201);
    pending = res.data;
    assert.equal(pending.order.status, 'PENDING_PAYMENT');
    assert.equal(pending.order.canRetryPayment, true);
    assert.ok(pending.payment?.gatewayOrderId.startsWith('order_mock_'));
    assert.equal(pending.payment?.amount, pending.order.payable);
    const retry = await h.call<{ payment: { gatewayOrderId: string } }>('POST', api(`/orders/${pending.order.id}/pay`), { token: alice.accessToken });
    assert.equal(retry.data.payment.gatewayOrderId, pending.payment?.gatewayOrderId);
  });

  test('a wrong signature or someone else’s order is refused', async () => {
    const bad = await h.call<ApiError>('POST', api('/payments/verify'), {
      token: alice.accessToken,
      body: { gatewayOrderId: pending.payment!.gatewayOrderId, paymentId: 'pay_test', signature: 'forged' },
    });
    assert.equal(bad.status, 400);
    assert.equal(bad.data.error.code, 'PAYMENT_SIGNATURE');
    const other = await h.call<ApiError>('POST', api('/payments/verify'), {
      token: bob.accessToken,
      body: { gatewayOrderId: pending.payment!.gatewayOrderId, paymentId: 'pay_test', signature: 'mock' },
    });
    assert.equal(other.status, 404);
  });

  test('a good payment places the order, and paying twice changes nothing', async () => {
    const body = { gatewayOrderId: pending.payment!.gatewayOrderId, paymentId: 'pay_test_1', signature: 'mock' };
    const ok = await h.call<{ order: Order }>('POST', api('/payments/verify'), { token: alice.accessToken, body });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.order.status, 'PLACED');
    assert.equal(ok.data.order.paymentStatus, 'PAID');
    const twice = await h.call<{ order: Order }>('POST', api('/payments/verify'), { token: alice.accessToken, body });
    assert.equal(twice.data.order.status, 'PLACED');
    assert.equal(await h.prisma.orderEvent.count({ where: { orderId: pending.order.id, status: 'PLACED' } }), 1, 'paying twice adds no second event');
    const retry = await h.call<ApiError>('POST', api(`/orders/${pending.order.id}/pay`), { token: alice.accessToken });
    assert.equal(retry.status, 409);
  });

  test('webhooks need a valid signature and also confirm payments', async () => {
    const res = await place(alice, { paymentMethod: 'RAZORPAY' });
    const gw = res.data.payment!.gatewayOrderId;
    const event = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_hook', order_id: gw, status: 'captured' } } } });
    const unsigned = await fetch(`${h.base}${api('/payments/webhook')}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: event });
    assert.equal(unsigned.status, 400);
    const signature = createHmac('sha256', 'api-test-webhook-secret').update(event).digest('hex');
    const signed = await fetch(`${h.base}${api('/payments/webhook')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signature },
      body: event,
    });
    assert.equal(signed.status, 200);
    const order = await h.prisma.order.findUniqueOrThrow({ where: { id: res.data.order.id } });
    assert.equal(order.status, 'PLACED');
    assert.equal(order.paymentStatus, 'PAID');
  });

  test('unpaid online orders expire and give their stock back', async () => {
    const before = await stock(h.seed.variants.seer1kg.id);
    const res = await place(alice, { paymentMethod: 'RAZORPAY', items: [{ variantId: h.seed.variants.seer1kg.id, quantity: 1 }] });
    assert.equal(await stock(h.seed.variants.seer1kg.id), before - 1);
    await h.prisma.order.update({ where: { id: res.data.order.id }, data: { createdAt: new Date(Date.now() - 60 * 60_000) } });
    const { expireUnpaidOrders } = await import('../src/modules/orders/orders.service');
    await expireUnpaidOrders();
    const order = await h.prisma.order.findUniqueOrThrow({ where: { id: res.data.order.id } });
    assert.equal(order.status, 'CANCELLED');
    assert.equal(order.paymentStatus, 'FAILED');
    assert.equal(await stock(h.seed.variants.seer1kg.id), before);
  });

  test('wallet covering the whole bill needs no gateway', async () => {
    await h.prisma.user.update({ where: { id: alice.user.id }, data: { walletBalance: 100000 } });
    const res = await place(alice, { paymentMethod: 'RAZORPAY', useWallet: true });
    assert.equal(res.status, 201);
    assert.equal(res.data.payment, null);
    assert.equal(res.data.order.paymentMethod, 'WALLET');
    assert.equal(res.data.order.paymentStatus, 'PAID');
    assert.equal(res.data.order.walletUsed, 69900);
    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: alice.user.id } });
    assert.equal(user.walletBalance, 100000 - 69900);
  });
});

describe('cancelling, rating and re-ordering', () => {
  test('cancelling returns stock, wallet money and the coupon', async () => {
    await h.prisma.user.update({ where: { id: bob.user.id }, data: { walletBalance: 10000 } });
    const bobAddress = (await h.call<{ address: { id: string } }>('POST', api('/users/addresses'), { token: bob.accessToken, body: addressBody() })).data.address.id;
    const before = await stock(h.seed.variants.seer500.id);
    const placed = await h.call<Placed>('POST', api('/orders'), {
      token: bob.accessToken,
      body: orderBody({ addressId: bobAddress, useWallet: true, couponCode: 'WELCOME100' }),
    });
    assert.equal(placed.status, 201, JSON.stringify(placed.data));
    assert.equal(placed.data.order.walletUsed, 10000);
    const id = placed.data.order.id;

    const cancelled = await h.call<{ order: Order }>('POST', api(`/orders/${id}/cancel`), { token: bob.accessToken });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.order.status, 'CANCELLED');
    assert.equal(cancelled.data.order.canCancel, false);
    assert.equal(await stock(h.seed.variants.seer500.id), before);
    assert.equal((await h.prisma.user.findUniqueOrThrow({ where: { id: bob.user.id } })).walletBalance, 10000);
    assert.equal(await h.prisma.couponRedemption.count({ where: { orderId: id } }), 0);

    const again = await h.call<ApiError>('POST', api(`/orders/${id}/cancel`), { token: bob.accessToken });
    assert.equal(again.status, 409);
    // the first-order coupon can be used again, because the cancelled order does not count
    const quote = await h.call<{ coupon: { valid: boolean } }>('POST', api('/cart/quote'), {
      token: bob.accessToken,
      body: { storeId: h.seed.shopA.id, items: [{ variantId: h.seed.variants.seer500.id, quantity: 1 }], couponCode: 'WELCOME100' },
    });
    assert.equal(quote.data.coupon.valid, true);
  });

  test("orders cannot be cancelled once packing starts, or by someone else", async () => {
    const placed = await place(alice);
    const id = placed.data.order.id;
    assert.equal((await h.call('POST', api(`/orders/${id}/cancel`), { token: bob.accessToken })).status, 404);
    await h.prisma.order.update({ where: { id }, data: { status: 'PACKING' } });
    const res = await h.call<ApiError>('POST', api(`/orders/${id}/cancel`), { token: alice.accessToken });
    assert.equal(res.status, 409);
    assert.match(res.data.error.message, /can no longer be cancelled/);
    const shortReason = await h.call<ApiError>('POST', api(`/orders/${id}/cancel`), { token: alice.accessToken, body: { reason: 'x' } });
    assert.equal(shortReason.status, 400);
  });

  test('rating: only after delivery, only once, 1 to 5 stars', async () => {
    const placed = await place(alice);
    const id = placed.data.order.id;
    const early = await h.call<ApiError>('POST', api(`/orders/${id}/review`), { token: alice.accessToken, body: { rating: 5 } });
    assert.equal(early.status, 400);
    await h.prisma.order.update({ where: { id }, data: { status: 'DELIVERED', deliveredAt: new Date() } });
    for (const rating of [0, 6, 4.5]) {
      assert.equal((await h.call('POST', api(`/orders/${id}/review`), { token: alice.accessToken, body: { rating } })).status, 400);
    }
    assert.equal((await h.call('POST', api(`/orders/${id}/review`), { token: bob.accessToken, body: { rating: 5 } })).status, 404);
    const ok = await h.call('POST', api(`/orders/${id}/review`), { token: alice.accessToken, body: { rating: 4, comment: 'Fresh!', tags: ['fresh'] } });
    assert.equal(ok.status, 201);
    const twice = await h.call<ApiError>('POST', api(`/orders/${id}/review`), { token: alice.accessToken, body: { rating: 5 } });
    assert.equal(twice.status, 409);
    const product = await h.prisma.product.findUniqueOrThrow({ where: { id: h.seed.products.seer.id } });
    assert.equal(product.ratingCount, 1);
    assert.equal(product.ratingAvg, 4);
  });

  test('re-order gives today’s prices and skips products no longer sold', async () => {
    const placed = await place(alice, {
      items: [
        { variantId: h.seed.variants.seer500.id, cutOptionId: h.seed.cuts.fillet.id, quantity: 1 },
        { variantId: h.seed.variants.chicken.id, quantity: 2 },
      ],
    });
    assert.equal(placed.status, 201, JSON.stringify(placed.data));
    await h.prisma.productVariant.update({ where: { id: h.seed.variants.seer500.id }, data: { price: 71900 } });
    await h.prisma.product.update({ where: { id: h.seed.products.chickenCurry.id }, data: { isActive: false } });
    const res = await h.call<{ items: { variantId: string; price: number; cutOptionId: string | null }[]; skipped: number }>('GET', api(`/orders/${placed.data.order.id}/reorder`), {
      token: alice.accessToken,
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.skipped, 1);
    assert.equal(res.data.items[0].price, 71900 + 6000);
    assert.equal(res.data.items[0].cutOptionId, h.seed.cuts.fillet.id);
    await h.prisma.productVariant.update({ where: { id: h.seed.variants.seer500.id }, data: { price: 69900 } });
    await h.prisma.product.update({ where: { id: h.seed.products.chickenCurry.id }, data: { isActive: true } });
    assert.equal((await h.call('GET', api(`/orders/${placed.data.order.id}/reorder`), { token: bob.accessToken })).status, 404);
  });

  test('home shows "order again" from delivered orders', async () => {
    const home = await h.call<{ orderAgain: { slug: string }[] }>('GET', api(`/catalog/home?storeId=${h.seed.shopA.id}`), { token: alice.accessToken });
    assert.ok(home.data.orderAgain.some((p) => p.slug === 'seer-fish'));
  });
});

describe('wallet, referrals and notifications', () => {
  test('wallet shows the balance and every movement', async () => {
    const res = await h.call<{ balance: number; transactions: { type: string; amount: number; balanceAfter: number }[] }>('GET', api('/users/wallet'), { token: alice.accessToken });
    assert.equal(res.status, 200);
    assert.equal(res.data.balance, 100000 - 69900);
    assert.equal(res.data.transactions[0].type, 'DEBIT');
    assert.equal(res.data.transactions[0].balanceAfter, res.data.balance);
  });

  test('referral code and share message', async () => {
    const res = await h.call<{ code: string; reward: number; invited: number; message: string }>('GET', api('/users/referral'), { token: alice.accessToken });
    assert.equal(res.data.code, alice.user.referralCode);
    assert.equal(res.data.reward, 10000);
    assert.match(res.data.message, new RegExp(alice.user.referralCode));
  });

  test('a friend who signs up with the code is linked; an unknown code is ignored', async () => {
    const friend = await h.login('9833000010', { referralCode: alice.user.referralCode.toLowerCase() });
    assert.equal(friend.isNewUser, true);
    const linked = await h.prisma.user.findUniqueOrThrow({ where: { id: friend.user.id } });
    assert.equal(linked.referredById, alice.user.id);
    const stranger = await h.login('9833000011', { referralCode: 'NOSUCHCODE' });
    assert.equal(stranger.isNewUser, true);
    assert.equal((await h.prisma.user.findUniqueOrThrow({ where: { id: stranger.user.id } })).referredById, null);
    const invited = await h.call<{ invited: number }>('GET', api('/users/referral'), { token: alice.accessToken });
    assert.equal(invited.data.invited, 1);
  });

  test('notifications can be listed and marked read', async () => {
    const list = await h.call<{ notifications: unknown[]; unread: number }>('GET', api('/users/notifications'), { token: alice.accessToken });
    assert.ok(list.data.notifications.length > 0);
    assert.ok(list.data.unread > 0);
    await h.call('POST', api('/users/notifications/read-all'), { token: alice.accessToken });
    const after = await h.call<{ unread: number }>('GET', api('/users/notifications'), { token: alice.accessToken });
    assert.equal(after.data.unread, 0);
  });
});
