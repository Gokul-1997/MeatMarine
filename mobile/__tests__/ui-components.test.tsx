import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Button, EmptyState, ErrorView, Price, Stepper } from '@/components/ui';

describe('Price', () => {
  test('shows the struck-out MRP and the saving', async () => {
    await render(<Price price={69900} mrp={84900} />);
    expect(screen.getByText('₹699')).toBeOnTheScreen();
    expect(screen.getByText('₹849')).toBeOnTheScreen();
    expect(screen.getByText('18% off')).toBeOnTheScreen();
  });

  test('no saving shown when there is none', async () => {
    await render(<Price price={69900} mrp={69900} />);
    expect(screen.queryByText(/off/)).toBeNull();
    expect(screen.queryByText('₹699')).toBeOnTheScreen();
  });

  test('the saving can be hidden', async () => {
    await render(<Price price={69900} mrp={84900} showOff={false} />);
    expect(screen.queryByText(/off/)).toBeNull();
  });
});

describe('Stepper', () => {
  test('plus and minus change the quantity', async () => {
    const onChange = jest.fn();
    await render(<Stepper value={2} onChange={onChange} />);
    await fireEvent.press(screen.getByLabelText('Increase quantity'));
    await fireEvent.press(screen.getByLabelText('Decrease quantity'));
    expect(onChange.mock.calls).toEqual([[3], [1]]);
  });

  test('at one item, minus removes it (bin icon)', async () => {
    const onChange = jest.fn();
    await render(<Stepper value={1} onChange={onChange} />);
    await fireEvent.press(screen.getByLabelText('Remove from cart'));
    expect(onChange).toHaveBeenCalledWith(0);
  });

  test('plus stops at the maximum', async () => {
    const onChange = jest.fn();
    await render(<Stepper value={20} max={20} onChange={onChange} />);
    expect(screen.getByLabelText('Increase quantity')).toBeDisabled();
    await fireEvent.press(screen.getByLabelText('Increase quantity'));
    expect(onChange).not.toHaveBeenCalled();
  });

  test('minus stops at the minimum when removing is not allowed', async () => {
    await render(<Stepper value={1} min={1} onChange={jest.fn()} />);
    expect(screen.getByLabelText('Decrease quantity')).toBeDisabled();
  });

  test('a custom plus action (open the options sheet) replaces the count change', async () => {
    const onChange = jest.fn();
    const onIncrement = jest.fn();
    await render(<Stepper value={20} max={20} onChange={onChange} onIncrement={onIncrement} />);
    await fireEvent.press(screen.getByLabelText('Increase quantity'));
    expect(onIncrement).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Button', () => {
  test('presses call the handler', async () => {
    const onPress = jest.fn();
    await render(<Button title="Add to cart" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add to cart' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('disabled and loading buttons cannot be pressed twice', async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<Button title="Place order" onPress={onPress} disabled />);
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();
    await rerender(<Button title="Place order" onPress={onPress} loading />);
    expect(screen.getByRole('button', { name: 'Place order' })).toBeBusy();
    await fireEvent.press(screen.getByRole('button', { name: 'Place order' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('empty and error states', () => {
  test('empty state shows its action', async () => {
    const onAction = jest.fn();
    await render(<EmptyState title="Your cart is empty" message="Let's fill it up" action="Browse" onAction={onAction} />);
    expect(screen.getByText('Your cart is empty')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Browse'));
    expect(onAction).toHaveBeenCalled();
  });

  test('error view offers a retry only when it can retry', async () => {
    const onRetry = jest.fn();
    const { rerender } = await render(<ErrorView message="No internet" onRetry={onRetry} />);
    expect(screen.getByText('No internet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Try again'));
    expect(onRetry).toHaveBeenCalled();
    await rerender(<ErrorView message="No internet" />);
    expect(screen.queryByText('Try again')).toBeNull();
  });
});
