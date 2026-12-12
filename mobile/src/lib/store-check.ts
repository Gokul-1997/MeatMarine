import { router } from 'expo-router';
import { Alert } from 'react-native';
import { api } from '@/lib/api';
import type { Serviceability, StoreInfo } from '@/lib/types';
import { useCart } from '@/store/cart';
import { useLocationStore, type DeliveryLocation } from '@/store/location';

/**
 * The saved delivery location remembers which store serves it. Stores can close, change their
 * delivery area, or a nearer store can open, so the app checks it again once per launch.
 * Outside every delivery area the customer keeps browsing the nearest store (browse-only).
 * A failed request keeps the saved location: the user may simply be offline.
 */
export async function revalidateSavedStore() {
  const saved = useLocationStore.getState().location;
  if (!saved) return;

  // A typed pincode has no exact point: its lat/lng are only the store's position
  const params = new URLSearchParams();
  if (saved.exact !== false) {
    params.set('lat', String(saved.lat));
    params.set('lng', String(saved.lng));
  }
  if (saved.pincode && /^\d{6}$/.test(saved.pincode)) params.set('pincode', saved.pincode);
  if (!params.toString()) return;

  let res: Serviceability;
  try {
    res = await api<Serviceability>(`/stores/serviceability?${params}`, { auth: false });
  } catch {
    return;
  }

  // The user picked another location while this request was in flight
  if (useLocationStore.getState().location !== saved) return;

  const wasDeliverable = saved.deliverable !== false;

  if (!res.serviceable) {
    if (!res.nearestStore) {
      // older server, or no store open at all: choose the location again
      useLocationStore.getState().clear();
      router.replace('/location');
      Alert.alert('Delivery location changed', 'We no longer deliver to your saved location. Please choose another one.');
      return;
    }
    if (!wasDeliverable && res.nearestStore.id === saved.storeId && res.nearestStore.name === saved.storeName) return;
    switchStore(saved, res.nearestStore, false);
    if (wasDeliverable) {
      Alert.alert("We don't deliver here now", `${res.message}\n\nYou can still look at products and prices. To order, choose a delivery address inside our area.`);
    }
    return;
  }

  if (wasDeliverable && res.store.id === saved.storeId && res.store.name === saved.storeName) return;
  switchStore(saved, res.store, true);
  if (!wasDeliverable) Alert.alert('Good news!', `We now deliver to ${saved.title}.`);
}

function switchStore(saved: DeliveryLocation, store: StoreInfo, deliverable: boolean) {
  const hadItems = useCart.getState().items.length > 0;
  useLocationStore.getState().setLocation({ ...saved, storeId: store.id, storeName: store.name, deliverable });
  useCart.getState().ensureStore(store.id);
  const cartCleared = hadItems && useCart.getState().items.length === 0;
  if (cartCleared) {
    Alert.alert('Your store changed', `Your items were from another store. Please add them again from ${store.name}.`);
  }
}
