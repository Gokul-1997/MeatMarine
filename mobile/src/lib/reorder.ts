import { router } from 'expo-router';
import { Alert } from 'react-native';
import { api, errorMessage } from './api';
import { useCart, type CartItem } from '@/store/cart';

/** One-tap reorder: adds a past order's items (at today's prices) to the cart. */
export async function reorder(orderId: string) {
  try {
    const res = await api<{ items: Omit<CartItem, 'key'>[]; skipped: number }>(`/orders/${orderId}/reorder`);
    if (!res.items.length) return Alert.alert('Not available', 'Items from this order are no longer available.');
    const { add } = useCart.getState();
    for (const { quantity, ...item } of res.items) add(item, quantity);
    router.navigate('/cart');
    if (res.skipped > 0) Alert.alert('Heads up', `${res.skipped} item(s) are no longer sold and were skipped.`);
  } catch (e) {
    Alert.alert('Could not reorder', errorMessage(e));
  }
}
