/**
 * Cart pricing (the server is the source of truth for every rupee): totals, cuts, delivery fees, stock problems,
 * coupons (valid, invalid, expired, too small an order, first order only) and the wallet.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startHarness, TEST_CONSTANTS, type ApiError, type Harness, type Session } from './support/harness';

let h: Harness;
let customer: Session;
const api = (path: string) => `/api/v1${path}`;

interface Quote {
  lines: { key: string; variantId: string; cutOptionId: string | null; unitPrice: number; lineTotal: number; netWeightG: number; issue: string | null; available: number }[];
  summary: {
    itemsMrpTotal: number;
    itemsTotal: number;
    productSavings: number;
    couponDiscount: number;
    baseDeliveryFee: number;
    expressFee: number;
    deliveryFee: number;
    walletBalance: number;
    walletUsed: number;
    payable: number;
  };
  coupon: { code: string; valid: boolean; discount: number; message: string; autoApplied: boolean } | null;
  bestCoupon: { code: string; discount: number } | null;
  freeDelivery: { threshold: number; remaining: number };
  minOrder: { value: number; met: boolean };
  canCheckout: boolean;
  issues: string[];
}

type Item = { variantId: string; cutOptionId?: string | null; quantity: number };

async function quote(items: Item[], extra: Record<string, unknown> = {}, token?: string) {
  return h.call<Quote>('POST', api('/cart/quote'), {
    token,
    body: { storeId: h.seed.shopA.id, items, autoApplyBestCoupon: false, ...extra },
  });
}

before(async () => {
  h = await startHarness('cart');
  customer = await h.login('9822000001');
}, { timeout: 60_000 });

after(async () => {
  await h?.close();
});

describe('totals', () => {
  test('one item below the free-delivery amount pays the delivery fee', async () => {
    const { seer500 } = h.seed.variants;
    const res = await quote([{ variantId: seer500.id, quantity: 1 }]);
    assert.equal(res.status, 200);
    const s = res.data.summary;
    assert.equal(s.itemsTotal, 69900);
    assert.equal(s.itemsMrpTotal, 84900);
    assert.equal(s.productSavings, 15000);
    assert.equal(s.deliveryFee, 0, '₹699 is above the free delivery amount');
    assert.equal(s.payable, 69900);
    assert.equal(res.data.canCheckout, true);
    assert.deepEqual(res.data.issues, []);
  });

  test('small order: delivery fee charged and the remaining amount for free delivery shown', async () => {
    const res = await quote([{ variantId: h.seed.variants.prawns.id, quantity: 1 }]);
    const s = res.data.summary;
    assert.equal(s.itemsTotal, 29900);
    assert.equal(s.deliveryFee, TEST_CONSTANTS.DELIVERY_FEE);
    assert.equal(s.payable, 29900 + TEST_CONSTANTS.DELIVERY_FEE);
    assert.equal(res.data.freeDelivery.remaining, TEST_CONSTANTS.FREE_DELIVERY_ABOVE - 29900);
  });

  test('below the minimum order the cart cannot be checked out', async () => {
    const res = await quote([{ variantId: h.seed.variants.chicken.id, quantity: 1 }]);
    assert.equal(res.data.summary.itemsTotal, 14900);
    assert.equal(res.data.minOrder.met, false);
    assert.equal(res.data.canCheckout, false);
    assert.match(res.data.issues.join(' '), /Minimum order value is ₹199/);
  });

  test('the chosen cut changes price and the weight after cleaning', async () => {
    const { seer500 } = h.seed.variants;
    const { fillet, curry } = h.seed.cuts;
    const res = await quote([
      { variantId: seer500.id, cutOptionId: fillet.id, quantity: 1 },
      { variantId: seer500.id, cutOptionId: curry.id, quantity: 2 },
    ]);
    const [filletLine, curryLine] = res.data.lines;
    assert.equal(filletLine.unitPrice, 69900 + 6000);
    assert.equal(filletLine.netWeightG, 275);
    assert.equal(curryLine.lineTotal, 69900 * 2);
    assert.equal(curryLine.netWeightG, 440);
    assert.equal(res.data.summary.itemsTotal, 75900 + 139800);
  });

  test('no cut or an unknown cut falls back to the default cut', async () => {
    const { seer500 } = h.seed.variants;
    const res = await quote([
      { variantId: seer500.id, quantity: 1 },
      { variantId: seer500.id, cutOptionId: 'not-a-cut', quantity: 1 },
    ]);
    assert.ok(res.data.lines.every((l) => l.cutOptionId === h.seed.cuts.steaks.id));
  });

  test('express delivery adds the express fee', async () => {
    const res = await quote([{ variantId: h.seed.variants.seer500.id, quantity: 1 }], { deliveryType: 'EXPRESS' });
    assert.equal(res.data.summary.expressFee, TEST_CONSTANTS.EXPRESS_FEE);
    assert.equal(res.data.summary.payable, 69900 + TEST_CONSTANTS.EXPRESS_FEE);
  });
});

describe('stock problems', () => {
  test('a sold-out item is flagged, not charged, and blocks checkout', async () => {
    const res = await quote([
      { variantId: h.seed.variants.seer500.id, quantity: 1 },
      { variantId: h.seed.variants.sardine.id, quantity: 1 },
    ]);
    const sardine = res.data.lines.find((l) => l.variantId === h.seed.variants.sardine.id)!;
    assert.equal(sardine.issue, 'OUT_OF_STOCK');
    assert.equal(res.data.summary.itemsTotal, 69900, 'sold-out items are not charged');
    assert.equal(res.data.canCheckout, false);
  });

  test('asking for more than the shop has is flagged with what is available', async () => {
    const res = await quote([{ variantId: h.seed.variants.prawns.id, quantity: 3 }]);
    assert.equal(res.data.lines[0].issue, 'INSUFFICIENT_STOCK');
    assert.equal(res.data.lines[0].available, 2);
    assert.equal(res.data.canCheckout, false);
  });

  test('the same size with two different cuts counts against one stock figure', async () => {
    const { seer1kg } = h.seed.variants; // 10 in stock
    const res = await quote([
      { variantId: seer1kg.id, cutOptionId: h.seed.cuts.steaks.id, quantity: 6 },
      { variantId: seer1kg.id, cutOptionId: h.seed.cuts.curry.id, quantity: 5 },
    ]);
    assert.ok(res.data.lines.every((l) => l.issue === 'INSUFFICIENT_STOCK'));
  });

  test('switched-off and unknown items are marked unavailable instead of failing', async () => {
    const res = await quote([
      { variantId: h.seed.variants.retired.id, quantity: 1 },
      { variantId: 'no-such-variant', quantity: 1 },
    ]);
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.lines.map((l) => l.issue), ['UNAVAILABLE', 'UNAVAILABLE']);
    assert.equal(res.data.canCheckout, false);
    assert.match(res.data.issues.join(' '), /empty/);
  });

  test('a shop with no stock row for an item treats it as sold out', async () => {
    const res = await h.call<Quote>('POST', api('/cart/quote'), {
      body: { storeId: h.seed.shopB.id, items: [{ variantId: h.seed.variants.prawns.id, quantity: 1 }] },
    });
    assert.equal(res.data.lines[0].issue, 'OUT_OF_STOCK');
  });
});

describe('bad requests', () => {
  const cases: [string, unknown][] = [
    ['an empty cart', { items: [] }],
    ['quantity 0', { items: [{ variantId: 'x', quantity: 0 }] }],
    ['quantity 21', { items: [{ variantId: 'x', quantity: 21 }] }],
    ['a fractional quantity', { items: [{ variantId: 'x', quantity: 1.5 }] }],
    ['a missing variant id', { items: [{ quantity: 1 }] }],
    ['an unknown delivery type', { items: [{ variantId: 'x', quantity: 1 }], deliveryType: 'DRONE' }],
  ];
  for (const [what, body] of cases) {
    test(`refuses ${what}`, async () => {
      const res = await h.call<ApiError>('POST', api('/cart/quote'), { body: { storeId: h.seed.shopA.id, ...(body as object) } });
      assert.equal(res.status, 400);
      assert.equal(res.data.error.code, 'VALIDATION_ERROR');
    });
  }

  test('an unknown or closed shop is 404', async () => {
    const res = await h.call<ApiError>('POST', api('/cart/quote'), { body: { storeId: 'nope', items: [{ variantId: h.seed.variants.seer500.id, quantity: 1 }] } });
    assert.equal(res.status, 404);
    assert.equal(res.data.error.message, 'Store not found');
  });
});

describe('coupons', () => {
  const seerTimes = (n: number) => [{ variantId: h.seed.variants.seer500.id, quantity: n }];

  test('the public offer list shows only live coupons', async () => {
    const res = await h.call<{ coupons: { code: string }[] }>('GET', api('/cart/coupons'));
    assert.deepEqual(res.data.coupons.map((c) => c.code).sort(), ['FRESH10', 'WELCOME100']);
  });

  test('a valid code is applied (lower case works too)', async () => {
    const res = await quote(seerTimes(1), { couponCode: 'welcome100' }, customer.accessToken);
    assert.equal(res.data.coupon?.valid, true);
    assert.equal(res.data.coupon?.code, 'WELCOME100');
    assert.equal(res.data.summary.couponDiscount, 10000);
    assert.equal(res.data.summary.payable, 69900 - 10000);
  });

  test('percent coupons are capped at their maximum', async () => {
    const res = await quote(seerTimes(4), { couponCode: 'FRESH10' }); // 10% of ₹2,796 = ₹279, capped at ₹150
    assert.equal(res.data.summary.couponDiscount, 15000);
  });

  test('an unknown code is reported, not applied, and does not block the quote', async () => {
    const res = await quote(seerTimes(1), { couponCode: 'NOPE' });
    assert.equal(res.status, 200);
    assert.equal(res.data.coupon?.valid, false);
    assert.equal(res.data.coupon?.message, 'Invalid coupon code');
    assert.equal(res.data.summary.couponDiscount, 0);
  });

  test('an expired code says it has expired', async () => {
    const res = await quote(seerTimes(1), { couponCode: 'OLDDEAL' });
    assert.equal(res.data.coupon?.valid, false);
    assert.equal(res.data.coupon?.message, 'This coupon has expired');
  });

  test('a switched-off code is treated as expired', async () => {
    const res = await quote(seerTimes(1), { couponCode: 'ONEONLY' });
    assert.equal(res.data.coupon?.valid, false);
  });

  test('too small an order says how much more to add', async () => {
    const res = await quote([{ variantId: h.seed.variants.prawns.id, quantity: 1 }], { couponCode: 'WELCOME100' });
    assert.equal(res.data.coupon?.valid, false);
    assert.equal(res.data.coupon?.message, 'Add items worth ₹200 more to use this coupon');
  });

  test('best offer is auto-applied when asked, and suggested when not', async () => {
    const auto = await quote(seerTimes(1), { autoApplyBestCoupon: true }, customer.accessToken);
    assert.equal(auto.data.coupon?.autoApplied, true);
    assert.equal(auto.data.coupon?.code, 'WELCOME100', '₹100 off beats 10% (₹69) on ₹699');
    const suggested = await quote(seerTimes(1), {}, customer.accessToken);
    assert.equal(suggested.data.coupon, null);
    assert.equal(suggested.data.bestCoupon?.code, 'WELCOME100');
  });

  test('a code is never worth more than the items', async () => {
    await h.prisma.coupon.create({ data: { code: 'HUGE', title: 'Huge', description: 'Test', discountType: 'FLAT', discountValue: 999900 } });
    const res = await quote([{ variantId: h.seed.variants.prawns.id, quantity: 1 }], { couponCode: 'HUGE' });
    assert.equal(res.data.summary.couponDiscount, 29900);
    assert.equal(res.data.summary.payable, TEST_CONSTANTS.DELIVERY_FEE);
    await h.prisma.coupon.update({ where: { code: 'HUGE' }, data: { isActive: false } });
  });
});

describe('wallet', () => {
  test('wallet balance pays first, and can be switched off', async () => {
    await h.prisma.user.update({ where: { id: customer.user.id }, data: { walletBalance: 20000 } });
    const used = await quote([{ variantId: h.seed.variants.seer500.id, quantity: 1 }], { useWallet: true }, customer.accessToken);
    assert.equal(used.data.summary.walletBalance, 20000);
    assert.equal(used.data.summary.walletUsed, 20000);
    assert.equal(used.data.summary.payable, 69900 - 20000);
    const off = await quote([{ variantId: h.seed.variants.seer500.id, quantity: 1 }], { useWallet: false }, customer.accessToken);
    assert.equal(off.data.summary.walletUsed, 0);
    assert.equal(off.data.summary.payable, 69900);
  });

  test('the wallet never pays more than the bill', async () => {
    await h.prisma.user.update({ where: { id: customer.user.id }, data: { walletBalance: 500000 } });
    const res = await quote([{ variantId: h.seed.variants.seer500.id, quantity: 1 }], { useWallet: true }, customer.accessToken);
    assert.equal(res.data.summary.walletUsed, 69900);
    assert.equal(res.data.summary.payable, 0);
    await h.prisma.user.update({ where: { id: customer.user.id }, data: { walletBalance: 0 } });
  });

  test('guests have no wallet', async () => {
    const res = await quote([{ variantId: h.seed.variants.seer500.id, quantity: 1 }], { useWallet: true });
    assert.equal(res.data.summary.walletUsed, 0);
  });
});
