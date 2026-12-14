import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ProductOptions } from '@/components/ProductOptions';
import { product, variant } from './support/fixtures';

async function renderOptions(overrides: Partial<Parameters<typeof ProductOptions>[0]> = {}) {
  const onVariant = jest.fn();
  const onCut = jest.fn();
  const props = { product: product(), variantId: 'v-500', cutId: 'c-steaks', onVariant, onCut, ...overrides };
  await render(<ProductOptions {...props} />);
  return { onVariant, onCut };
}

describe('ProductOptions', () => {
  test('lists sizes with prices and cuts with their weight after cleaning', async () => {
    await renderOptions();
    expect(screen.getByText(/Select weight/)).toBeOnTheScreen();
    expect(screen.getByText('₹699')).toBeOnTheScreen();
    expect(screen.getByText('₹1,349')).toBeOnTheScreen();
    expect(screen.getByText('Fillet')).toBeOnTheScreen();
    expect(screen.getByText('+₹60')).toBeOnTheScreen();
    expect(screen.getByText(/You get ~410 g after cleaning/)).toBeOnTheScreen();
  });

  test('choosing a size and a cut reports the choice', async () => {
    const { onVariant, onCut } = await renderOptions();
    await fireEvent.press(screen.getByText('1 kg'));
    await fireEvent.press(screen.getByText('Curry cut'));
    expect(onVariant).toHaveBeenCalledWith('v-1kg');
    expect(onCut).toHaveBeenCalledWith('c-curry');
  });

  test('the weight after cleaning follows the chosen cut', async () => {
    await renderOptions({ cutId: 'c-fillet' });
    expect(screen.getByText(/You get ~275 g after cleaning/)).toBeOnTheScreen();
  });

  test('a pack like "2 pcs (600-800 g)" reads on two lines', async () => {
    const p = product({
      variants: [variant({ id: 'v1', label: '1 pc (300-400 g)' }), variant({ id: 'v2', label: '2 pcs (600-800 g)' })],
    });
    await renderOptions({ product: p, variantId: 'v1' });
    expect(screen.getByText('2 pcs')).toBeOnTheScreen();
    expect(screen.getByText('600-800 g')).toBeOnTheScreen();
  });

  test('a sold-out size cannot be chosen and says so', async () => {
    const p = product({ variants: [variant(), variant({ id: 'v-1kg', label: '1 kg', inStock: false })] });
    const { onVariant } = await renderOptions({ product: p });
    expect(screen.getByText('Sold out')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('1 kg'));
    expect(onVariant).not.toHaveBeenCalled();
  });

  test('a low-stock size warns the customer', async () => {
    const p = product({ variants: [variant(), variant({ id: 'v-1kg', label: '1 kg', lowStock: true })] });
    await renderOptions({ product: p });
    expect(screen.getByText('Only a few left')).toBeOnTheScreen();
  });

  test('nothing lost in cleaning (dry fish, eggs): no "before cleaning" wording', async () => {
    const dry = product({ kind: 'DRY_FISH', variants: [variant({ label: '200 g', grossWeightG: 200, netWeightG: 200 })], cutOptions: [] });
    await renderOptions({ product: dry, cutId: null });
    expect(screen.getByText(/You get 200 g/)).toBeOnTheScreen();
    expect(screen.queryByText(/before cleaning/)).toBeNull();
    expect(screen.queryByText(/after cleaning/)).toBeNull();
  });

  test('one size and no cuts: only the weight box is shown', async () => {
    await renderOptions({ product: product({ variants: [variant()], cutOptions: [] }), cutId: null });
    expect(screen.queryByText(/Select weight/)).toBeNull();
    expect(screen.getByText(/Price is for 500 g before cleaning/)).toBeOnTheScreen();
  });
});
