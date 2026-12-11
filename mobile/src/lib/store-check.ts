import { router } from 'expo-router';
import { Alert } from 'react-native';
import { api } from '@/lib/api';
import type { Serviceability } from '@/lib/types';
import { useCart } from '@/store/cart';
import { useLocationStore } from '@/store/location';

/**
 * The saved delivery location remembers which store serves it. Stores can close, change their
 * delivery area, or a nearer store can open, so the app checks it again once per launch.
 * A failed request keeps the saved location: the user may simply be offline.
 */
export async function revalidateSavedStore() {
  const saved = useLocationStore.getState().location;
  if (!saved) return;

  const params = new URLSearchParams({ lat: String(saved.lat), lng: String(saved.lng) });
  if (saved.pincode && /^\d{6}$/.test(saved.pincode)) params.set('pincode', saved.pincode);

  let res: Serviceability;
  try {
    res = await api<Serviceability>(`/stores/serviceability?${params}`, { auth: false });
  } catch {
    return;
  }

  // The user picked another location while this request was in flight
  if (useLocationStore.getState().location !== saved) return;

  if (!res.serviceable) {
    useLocationStore.getState().clear();
    router.replace('/location');
    Alert.alert('Delivery location changed', 'We no longer deliver to your saved location. Please choose another one.');
    return;
  }

  if (res.store.id === saved.storeId && res.store.name === saved.storeName) return;

  const hadItems = useCart.getState().items.length > 0;
  useLocationStore.getState().setLocation({ ...saved, storeId: res.store.id, storeName: res.store.name });
  useCart.getState().ensureStore(res.store.id);
  const cartCleared = hadItems && useCart.getState().items.length === 0;
  if (cartCleared) {
    Alert.alert('Your store changed', `${res.store.name} now delivers to you. Please add your items again from this store.`);
  }
}
