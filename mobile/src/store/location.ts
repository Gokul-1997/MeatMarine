import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface DeliveryLocation {
  lat: number;
  lng: number;
  /** false when lat/lng are only the store's position, because the customer typed a pincode */
  exact?: boolean;
  pincode: string | null;
  title: string; // "Velachery"
  subtitle: string; // "Chennai 600042"
  storeId: string;
  storeName: string;
  /**
   * false: outside every delivery area. The app still shows this store's products and prices, and
   * an order needs a delivery address inside the area. Locations saved before this field = true.
   */
  deliverable?: boolean;
}

interface LocationState {
  location: DeliveryLocation | null;
  setLocation: (l: DeliveryLocation) => void;
  clear: () => void;
}

export const useLocationStore = create<LocationState>()(
  persist(
    (set) => ({
      location: null,
      setLocation: (location) => set({ location }),
      clear: () => set({ location: null }),
    }),
    { name: 'mm.location', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export const useStoreId = () => useLocationStore((s) => s.location?.storeId);

/** false while the customer only browses from outside the delivery area */
export const useCanDeliver = () => useLocationStore((s) => s.location?.deliverable !== false);
