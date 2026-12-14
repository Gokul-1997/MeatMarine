import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { DeliveryType, ProductKind } from '@/lib/types';

/**
 * The cart lives on the device so guests can shop without logging in.
 * Prices shown here are display snapshots – the server re-prices everything via /cart/quote.
 */
export interface CartItem {
  key: string; // variantId:cutOptionId
  variantId: string;
  cutOptionId: string | null;
  quantity: number;
  productId: string;
  productSlug: string;
  name: string;
  localName: string | null;
  kind: ProductKind;
  imageUrl: string | null;
  variantLabel: string;
  cutName: string | null;
  price: number;
  mrp: number;
}

export type CouponMode = 'auto' | 'manual' | 'none';

interface CartState {
  items: CartItem[];
  storeId: string | null;
  couponMode: CouponMode;
  couponCode: string | null;
  useWallet: boolean;
  deliveryType: DeliveryType;
  slot: { date: string; startTime: string; label: string } | null;
  addressId: string | null;
  paymentMethod: 'RAZORPAY' | 'COD';
  instructions: string[];
  note: string;

  add: (item: Omit<CartItem, 'key' | 'quantity'>, qty?: number) => void;
  setQty: (key: string, qty: number) => void;
  remove: (key: string) => void;
  clear: () => void;
  replaceItems: (items: CartItem[]) => void;
  ensureStore: (storeId: string) => void;
  applyCoupon: (code: string) => void;
  removeCoupon: () => void;
  set: (partial: Partial<Pick<CartState, 'useWallet' | 'deliveryType' | 'slot' | 'addressId' | 'paymentMethod' | 'instructions' | 'note'>>) => void;
}

export const itemKey = (variantId: string, cutOptionId: string | null) => `${variantId}:${cutOptionId ?? ''}`;

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      storeId: null,
      couponMode: 'auto',
      couponCode: null,
      useWallet: true,
      deliveryType: 'SCHEDULED',
      slot: null,
      addressId: null,
      paymentMethod: 'RAZORPAY',
      instructions: [],
      note: '',

      add: (item, qty = 1) => {
        const key = itemKey(item.variantId, item.cutOptionId);
        const existing = get().items.find((i) => i.key === key);
        if (existing) {
          set({ items: get().items.map((i) => (i.key === key ? { ...i, quantity: Math.min(20, i.quantity + qty) } : i)) });
        } else {
          set({ items: [...get().items, { ...item, key, quantity: Math.min(20, Math.max(1, Math.round(qty))) }] });
        }
      },
      setQty: (key, qty) =>
        set({
          items: qty <= 0 ? get().items.filter((i) => i.key !== key) : get().items.map((i) => (i.key === key ? { ...i, quantity: Math.min(20, qty) } : i)),
        }),
      remove: (key) => set({ items: get().items.filter((i) => i.key !== key) }),
      clear: () => set({ items: [], couponMode: 'auto', couponCode: null, slot: null, note: '', instructions: [] }),
      replaceItems: (items) => set({ items }),
      // Stock & prices are per store – switching to another store's area empties the cart
      ensureStore: (storeId) => {
        if (get().storeId && get().storeId !== storeId) set({ items: [], slot: null, storeId });
        else if (!get().storeId) set({ storeId });
      },
      applyCoupon: (code) => set({ couponMode: 'manual', couponCode: code.trim().toUpperCase() }),
      removeCoupon: () => set({ couponMode: 'none', couponCode: null }),
      set: (partial) => set(partial),
    }),
    { name: 'mm.cart', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export const useCartCount = () => useCart((s) => s.items.reduce((n, i) => n + i.quantity, 0));
export const useCartTotal = () => useCart((s) => s.items.reduce((n, i) => n + i.price * i.quantity, 0));

/** Total quantity of a product in the cart (across variants/cuts). */
export const useProductQty = (productId: string) =>
  useCart((s) => s.items.filter((i) => i.productId === productId).reduce((n, i) => n + i.quantity, 0));
