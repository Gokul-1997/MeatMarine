/**
 * The Add button on product cards: adding, changing quantity, opening the options sheet, and "notify me"
 * for sold-out items (guest, success and failure).
 */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { ApiError } from '@/lib/api';

const mockApi = jest.fn<(path: string, opts?: unknown) => Promise<unknown>>();
const mockPush = jest.fn();
const mockNavigate = jest.fn();
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (path: string, opts?: unknown) => mockApi(path, opts) };
});
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to), navigate: (to: unknown) => mockNavigate(to) } }));

import { AddButton } from '@/components/AddButton';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useLocationStore } from '@/store/location';
import { useAddSheet } from '@/store/sheet';
import { cut, product, variant } from './support/fixtures';

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
const simple = () => product({ variants: [variant()], cutOptions: [cut()] });
const count = () => useCart.getState().items.reduce((n, i) => n + i.quantity, 0);

beforeEach(() => {
  mockApi.mockReset();
  mockPush.mockReset();
  alert.mockClear();
  useCart.setState({ items: [] });
  useAddSheet.setState({ product: null });
  useAuth.setState({ accessToken: null, refreshToken: null, user: null });
  useLocationStore.setState({ location: { storeId: 'shop-a' } as never });
});

describe('in stock', () => {
  test('one size and one cut: Add puts it in the cart and turns into a counter', async () => {
    await render(<AddButton product={simple()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add Seer Fish to cart' }));
    expect(count()).toBe(1);
    expect(useCart.getState().items[0]).toMatchObject({ variantId: 'v-500', cutOptionId: 'c-steaks', price: 69900 });
    await fireEvent.press(screen.getByLabelText('Increase quantity'));
    expect(count()).toBe(2);
    await fireEvent.press(screen.getByLabelText('Decrease quantity'));
    await fireEvent.press(screen.getByLabelText('Remove from cart'));
    expect(count()).toBe(0);
    expect(screen.getByRole('button', { name: 'Add Seer Fish to cart' })).toBeOnTheScreen();
  });

  test('several sizes or cuts: Add opens the chooser instead and says how many options', async () => {
    await render(<AddButton product={product()} />);
    expect(screen.getByText('2 sizes · 3 cuts')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add Seer Fish to cart' }));
    expect(useAddSheet.getState().product?.id).toBe('p-seer');
    expect(count()).toBe(0);
  });

  test('the first size in stock is used when the first is sold out', async () => {
    const p = product({ variants: [variant({ inStock: false }), variant({ id: 'v-1kg', label: '1 kg', price: 134900 })], cutOptions: [] });
    useAddSheet.setState({ product: null });
    await render(<AddButton product={{ ...p, variants: [p.variants[1]] }} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add Seer Fish to cart' }));
    expect(useCart.getState().items[0].variantId).toBe('v-1kg');
  });

  test('the same product added with two different cuts: minus asks to use the cart', async () => {
    const p = product();
    useCart.getState().add({ ...itemFor(p, 'c-steaks') });
    useCart.getState().add({ ...itemFor(p, 'c-curry') });
    await render(<AddButton product={p} />);
    await fireEvent.press(screen.getByLabelText('Decrease quantity'));
    expect(alert).toHaveBeenCalledWith('Remove from cart', expect.stringContaining('different options'), expect.anything());
    expect(count()).toBe(2);
  });
});

describe('sold out', () => {
  const soldOut = () => product({ inStock: false, variants: [variant({ inStock: false })] });

  test('guests are asked to log in first', async () => {
    await render(<AddButton product={soldOut()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Notify me when Seer Fish is back' }));
    expect(mockPush).toHaveBeenCalledWith('/login');
    expect(mockApi).not.toHaveBeenCalled();
  });

  test('logged in: the reminder is saved and the button confirms it', async () => {
    useAuth.setState({ accessToken: 'token', refreshToken: 'refresh' });
    mockApi.mockResolvedValue({ ok: true });
    await render(<AddButton product={soldOut()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Notify me when Seer Fish is back' }));
    await screen.findByText('We’ll notify you');
    expect(mockApi).toHaveBeenCalledWith('/catalog/products/p-seer/notify-me', { method: 'POST', body: { storeId: 'shop-a' } });
  });

  test('if saving fails, the reason is shown and the button stays', async () => {
    useAuth.setState({ accessToken: 'token', refreshToken: 'refresh' });
    mockApi.mockRejectedValue(new ApiError(0, 'NETWORK', 'Unable to reach Meat Marine. Please check your internet connection.'));
    await render(<AddButton product={soldOut()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Notify me when Seer Fish is back' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not set reminder', 'Unable to reach Meat Marine. Please check your internet connection.'));
    expect(screen.getByText('Notify me')).toBeOnTheScreen();
  });
});

function itemFor(p: ReturnType<typeof product>, cutId: string) {
  const v = p.variants[0];
  const c = p.cutOptions.find((x) => x.id === cutId)!;
  return {
    variantId: v.id,
    cutOptionId: c.id,
    productId: p.id,
    productSlug: p.slug,
    name: p.name,
    localName: p.localName,
    kind: p.kind,
    imageUrl: null,
    variantLabel: v.label,
    cutName: c.name,
    price: v.price,
    mrp: v.mrp,
  };
}
