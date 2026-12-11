import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { PaymentPayload } from '@/lib/types';

interface UiState {
  recentSearches: string[];
  addRecentSearch: (q: string) => void;
  clearRecentSearches: () => void;
}

export const useUi = create<UiState>()(
  persist(
    (set, get) => ({
      recentSearches: [],
      addRecentSearch: (q) => {
        const term = q.trim();
        if (!term) return;
        set({ recentSearches: [term, ...get().recentSearches.filter((s) => s.toLowerCase() !== term.toLowerCase())].slice(0, 8) });
      },
      clearRecentSearches: () => set({ recentSearches: [] }),
    }),
    { name: 'mm.ui', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** In-memory hand-off of the payment payload from checkout to the payment screen. */
interface PendingPayment {
  orderId: string;
  orderNumber: string;
  payment: PaymentPayload;
}
export const usePendingPayment = create<{ pending: PendingPayment | null; setPending: (p: PendingPayment | null) => void }>(
  (set) => ({ pending: null, setPending: (pending) => set({ pending }) }),
);
