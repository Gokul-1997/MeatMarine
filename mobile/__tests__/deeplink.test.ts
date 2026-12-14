import { beforeEach, describe, expect, jest, test } from '@jest/globals';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));

import { openDeeplink } from '@/lib/deeplink';
import { useCart } from '@/store/cart';

beforeEach(() => {
  mockPush.mockClear();
  useCart.setState({ couponMode: 'auto', couponCode: null });
});

describe('banner and notification links', () => {
  test('category, product and order links open those screens', () => {
    openDeeplink('category/fish');
    openDeeplink('product/seer-fish');
    openDeeplink('order/abc123');
    expect(mockPush.mock.calls).toEqual([
      [{ pathname: '/category/[slug]', params: { slug: 'fish' } }],
      [{ pathname: '/product/[slug]', params: { slug: 'seer-fish' } }],
      [{ pathname: '/order/[id]', params: { id: 'abc123' } }],
    ]);
  });

  test('a coupon link applies the code and opens the offers', () => {
    openDeeplink('coupon/welcome100');
    expect(useCart.getState().couponCode).toBe('WELCOME100');
    expect(mockPush).toHaveBeenCalledWith('/offers');
  });

  test('the fair weight page link works; unknown pages do nothing', () => {
    openDeeplink('page/fair-weight');
    openDeeplink('page/unknown');
    expect(mockPush.mock.calls).toEqual([['/fair-weight']]);
  });

  test('a leading slash or spaces are tolerated', () => {
    openDeeplink(' /category/fish ');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/category/[slug]', params: { slug: 'fish' } });
  });

  test.each([[null], [undefined], [''], ['category'], ['category/'], ['nonsense/value'], ['https://example.com']])(
    'broken link %p is ignored instead of opening an empty screen',
    (link) => {
      openDeeplink(link);
      expect(mockPush).not.toHaveBeenCalled();
    },
  );
});
