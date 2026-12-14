import { beforeEach, describe, expect, test } from '@jest/globals';
import { itemKey, useCart, type CartItem } from '@/store/cart';

const seer = {
  variantId: 'v-seer-500',
  cutOptionId: 'c-steaks',
  productId: 'p-seer',
  productSlug: 'seer-fish',
  name: 'Seer Fish',
  localName: 'Vanjaram',
  kind: 'FISH' as const,
  imageUrl: null,
  variantLabel: '500 g',
  cutName: 'Steaks',
  price: 69900,
  mrp: 84900,
};

const cart = () => useCart.getState();
const count = () => cart().items.reduce((n, i) => n + i.quantity, 0);

beforeEach(() => {
  useCart.setState({ items: [], storeId: null, couponMode: 'auto', couponCode: null, slot: null });
});

describe('adding', () => {
  test('a new item starts at the chosen quantity', () => {
    cart().add(seer);
    expect(cart().items).toHaveLength(1);
    expect(cart().items[0].key).toBe('v-seer-500:c-steaks');
    expect(cart().items[0].quantity).toBe(1);
  });

  test('adding the same size and cut again adds to the same line', () => {
    cart().add(seer, 2);
    cart().add(seer, 3);
    expect(cart().items).toHaveLength(1);
    expect(count()).toBe(5);
  });

  test('a different cut is a separate line', () => {
    cart().add(seer);
    cart().add({ ...seer, cutOptionId: 'c-curry', cutName: 'Curry cut' });
    expect(cart().items.map((i) => i.key)).toEqual(['v-seer-500:c-steaks', 'v-seer-500:c-curry']);
  });

  test('items without cleaning options get a key without a cut', () => {
    expect(itemKey('v-eggs', null)).toBe('v-eggs:');
  });

  test('quantities never go above 20 or below 1', () => {
    cart().add(seer, 50);
    expect(count()).toBe(20);
    cart().add(seer, 5);
    expect(count()).toBe(20);
    useCart.setState({ items: [] });
    cart().add(seer, 0);
    expect(count()).toBe(1);
  });
});

describe('changing quantity', () => {
  test('set, cap at 20, and 0 removes the line', () => {
    cart().add(seer);
    const key = cart().items[0].key;
    cart().setQty(key, 4);
    expect(count()).toBe(4);
    cart().setQty(key, 99);
    expect(count()).toBe(20);
    cart().setQty(key, 0);
    expect(cart().items).toEqual([]);
  });

  test('changing a line that is no longer there does nothing', () => {
    cart().add(seer);
    cart().setQty('missing:', 3);
    expect(count()).toBe(1);
  });

  test('remove takes out only that line', () => {
    cart().add(seer);
    cart().add({ ...seer, cutOptionId: null, cutName: null });
    cart().remove('v-seer-500:');
    expect(cart().items.map((i) => i.key)).toEqual(['v-seer-500:c-steaks']);
  });
});

describe('shop changes and clearing', () => {
  test('moving to another shop empties the cart (stock and prices are per shop)', () => {
    cart().ensureStore('shop-a');
    cart().add(seer);
    cart().ensureStore('shop-a');
    expect(count()).toBe(1);
    cart().ensureStore('shop-b');
    expect(cart().items).toEqual([]);
    expect(cart().storeId).toBe('shop-b');
  });

  test('clear resets items, coupon and slot but keeps the payment choice', () => {
    cart().add(seer);
    cart().applyCoupon(' fresh10 ');
    cart().set({ paymentMethod: 'COD', slot: { date: '2026-12-15', startTime: '06:00', label: 'Tomorrow' } });
    cart().clear();
    expect(cart().items).toEqual([]);
    expect(cart().couponMode).toBe('auto');
    expect(cart().couponCode).toBeNull();
    expect(cart().slot).toBeNull();
    expect(cart().paymentMethod).toBe('COD');
  });
});

describe('coupons', () => {
  test('a typed code is trimmed and upper-cased', () => {
    cart().applyCoupon('  welcome100 ');
    expect(cart().couponMode).toBe('manual');
    expect(cart().couponCode).toBe('WELCOME100');
  });

  test('removing a coupon also stops the automatic best offer', () => {
    cart().removeCoupon();
    expect(cart().couponMode).toBe('none');
  });
});

describe('replacing items after a stock check', () => {
  test('the cart can be replaced with the fixed lines', () => {
    cart().add(seer, 3);
    const fixed: CartItem[] = cart().items.map((i) => ({ ...i, quantity: 2 }));
    cart().replaceItems(fixed);
    expect(count()).toBe(2);
  });
});
