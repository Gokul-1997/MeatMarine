import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface DeliveryLocation {
  lat: number;
  lng: number;
  pincode: string | null;
  title: string; // "Velachery"
  subtitle: string; // "Chennai 600042"
  storeId: string;
  storeName: string;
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
