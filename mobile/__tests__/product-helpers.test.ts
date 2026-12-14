import { describe, expect, test } from '@jest/globals';
import { needsChooser, toCartItem } from '@/components/AddButton';
import { metaParts, showsPerKg } from '@/components/ProductCard';
import { splitLabel } from '@/lib/format';
import { bannerPhoto, categoryPhoto, productPhoto } from '@/lib/photos';
import { cut, product, variant } from './support/fixtures';

describe('splitLabel', () => {
  test.each([
    ['2 pcs (600-800 g)', ['2 pcs', '600-800 g']],
    ['1 pc (300-400 g)', ['1 pc', '300-400 g']],
    ['500 g', ['500 g', null]],
    ['30 pcs', ['30 pcs', null]],
    ['(only brackets)', ['', 'only brackets']],
  ])('%p', (label, parts) => {
    expect(splitLabel(label)).toEqual(parts);
  });
});

describe('product card text', () => {
  test('size, weight after cleaning and serves', () => {
    expect(metaParts(product())).toEqual(['500 g', 'Net ~410 g', 'Serves 2']);
  });
  test('pieces are shown when nothing is lost in cleaning', () => {
    const eggs = product({ kind: 'EGG', variants: [variant({ label: '6 pcs', grossWeightG: 270, netWeightG: 270, pieces: '6 eggs', serves: null })] });
    expect(metaParts(eggs)).toEqual(['6 pcs', '6 eggs']);
  });
  test('a product without sizes shows nothing instead of crashing', () => {
    expect(metaParts(product({ variants: [] }))).toEqual([]);
  });
  test('price per kg only for fish and meat', () => {
    expect(showsPerKg(product())).toBe(true);
    expect(showsPerKg(product({ kind: 'EGG' }))).toBe(false);
    expect(showsPerKg(product({ kind: 'READY_TO_COOK' }))).toBe(false);
  });
});

describe('adding to the cart', () => {
  test('the chosen cut adds its extra price', () => {
    const item = toCartItem(product(), 'v-500', 'c-fillet');
    expect(item).toMatchObject({ variantLabel: '500 g', cutName: 'Fillet', price: 69900 + 6000, mrp: 84900 + 6000 });
  });
  test('an unknown cut is ignored', () => {
    const item = toCartItem(product(), 'v-1kg', 'c-gone');
    expect(item).toMatchObject({ cutOptionId: null, cutName: null, price: 134900 });
  });
  test('the chooser opens only when there is something to choose', () => {
    expect(needsChooser(product())).toBe(true);
    expect(needsChooser(product({ variants: [variant()], cutOptions: [cut()] }))).toBe(false);
    expect(needsChooser(product({ variants: [variant()], cutOptions: [] }))).toBe(false);
  });
});

describe('placeholder photos', () => {
  test('known products and categories have a photo; unknown ones fall back', () => {
    expect(productPhoto('seer-fish-vanjaram')).toBeTruthy();
    expect(productPhoto('no-such-product')).toBeNull();
    expect(productPhoto(null)).toBeNull();
    expect(categoryPhoto('fish')).toBeTruthy();
    expect(categoryPhoto('unknown')).toBeNull();
  });
  test('banners get the photo of what they link to', () => {
    expect(bannerPhoto('category/fish')).toBeTruthy();
    expect(bannerPhoto('product/seer-fish-vanjaram')).toBe(productPhoto('seer-fish-vanjaram'));
    expect(bannerPhoto('coupon/WELCOME100')).toBeTruthy();
    expect(bannerPhoto('page/fair-weight')).toBeNull();
    expect(bannerPhoto(undefined)).toBeNull();
  });
});
