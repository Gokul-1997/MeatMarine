import { create } from 'zustand';
import type { Product } from '@/lib/types';

/** Controls the global "choose weight & cut" bottom sheet. */
export const useAddSheet = create<{ product: Product | null; open: (p: Product) => void; close: () => void }>((set) => ({
  product: null,
  open: (product) => set({ product }),
  close: () => set({ product: null }),
}));
