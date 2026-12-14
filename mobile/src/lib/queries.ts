import { keepPreviousData, QueryClient, useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { api } from './api';
import type {
  Address,
  AppNotification,
  Category,
  CouponSummary,
  DeliveryOptions,
  HomeData,
  Order,
  OrderListItem,
  Product,
  Quote,
  Serviceability,
  User,
  WalletTxn,
} from './types';
import { useAuth, useIsLoggedIn } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useStoreId } from '@/store/location';

export const queryClient = new QueryClient({
  defaultOptions: {
    // "window focus" = app back in the foreground (wired to AppState in the root layout)
    queries: { staleTime: 60_000, retry: 1 },
  },
});

/**
 * Tabs stay mounted, so their data can go old (or have failed while offline) behind the scenes.
 * This refreshes a query each time its screen comes back into view, if it is stale or failed.
 */
export function useRefetchOnFocus(query: { refetch: () => unknown; isStale: boolean; isError: boolean }) {
  const latest = useRef(query);
  useEffect(() => {
    latest.current = query;
  });
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false; // the first visit loads it anyway
        return;
      }
      const q = latest.current;
      if (q.isError || q.isStale) void q.refetch();
    }, []),
  );
}

const qs = (params: Record<string, string | undefined>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][];
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
};

// ───────────── Catalog ─────────────

export function useHome() {
  const storeId = useStoreId();
  const loggedIn = useIsLoggedIn();
  return useQuery({
    queryKey: ['home', storeId, loggedIn],
    queryFn: () => api<HomeData>(`/catalog/home${qs({ storeId })}`),
    enabled: !!storeId,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => api<{ categories: Category[] }>('/catalog/categories', { auth: false }),
    staleTime: 10 * 60_000,
  });
}

export function useCategoryProducts(slug: string) {
  const storeId = useStoreId();
  return useQuery({
    queryKey: ['category', slug, storeId],
    queryFn: () => api<{ category: Category; products: Product[] }>(`/catalog/categories/${slug}/products${qs({ storeId })}`, { auth: false }),
  });
}

export function useProduct(slug: string) {
  const storeId = useStoreId();
  return useQuery({
    queryKey: ['product', slug, storeId],
    queryFn: () => api<{ product: Product; related: Product[] }>(`/catalog/products/${slug}${qs({ storeId })}`, { auth: false }),
  });
}

export function useSearch(q: string) {
  const storeId = useStoreId();
  return useQuery({
    queryKey: ['search', q, storeId],
    queryFn: () => api<{ products: Product[] }>(`/catalog/search${qs({ q, storeId })}`, { auth: false }),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
  });
}

export function useDeliveryOptions() {
  const storeId = useStoreId();
  return useQuery({
    queryKey: ['slots', storeId],
    queryFn: () => api<DeliveryOptions>(`/stores/${storeId}/slots`, { auth: false }),
    enabled: !!storeId,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export function useCoupons() {
  return useQuery({
    queryKey: ['coupons'],
    queryFn: () => api<{ coupons: CouponSummary[] }>('/cart/coupons', { auth: false }),
  });
}

// ───────────── Cart quote ─────────────

export function useQuote() {
  const storeId = useStoreId();
  const loggedIn = useIsLoggedIn();
  const items = useCart((s) => s.items);
  const couponMode = useCart((s) => s.couponMode);
  const couponCode = useCart((s) => s.couponCode);
  const useWallet = useCart((s) => s.useWallet);
  const deliveryType = useCart((s) => s.deliveryType);

  const payloadItems = items.map((i) => ({ variantId: i.variantId, cutOptionId: i.cutOptionId, quantity: i.quantity }));
  return useQuery({
    queryKey: ['quote', storeId, payloadItems, couponMode, couponCode, useWallet, deliveryType, loggedIn],
    queryFn: () =>
      api<Quote>('/cart/quote', {
        method: 'POST',
        body: {
          storeId,
          items: payloadItems,
          couponCode: couponMode === 'manual' ? couponCode : null,
          autoApplyBestCoupon: couponMode === 'auto',
          useWallet,
          deliveryType,
        },
      }),
    enabled: !!storeId && items.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

// ───────────── Account ─────────────

export function useMe() {
  const loggedIn = useIsLoggedIn();
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const data = await api<{ user: User }>('/users/me');
      useAuth.getState().setUser(data.user);
      return data.user;
    },
    enabled: loggedIn,
  });
}

export function useAddresses() {
  const loggedIn = useIsLoggedIn();
  return useQuery({
    queryKey: ['addresses'],
    queryFn: () => api<{ addresses: Address[] }>('/users/addresses'),
    enabled: loggedIn,
  });
}

/** Whether we deliver to this address. The server checks it again when the order is placed. */
export function useAddressArea(address: Address | null) {
  return useQuery({
    queryKey: ['address-area', address?.lat, address?.lng, address?.pincode],
    queryFn: () =>
      api<Serviceability>(`/stores/serviceability${qs({ lat: String(address!.lat), lng: String(address!.lng), pincode: address!.pincode })}`, {
        auth: false,
      }),
    enabled: !!address,
    staleTime: 5 * 60_000,
  });
}

export function useWallet() {
  return useQuery({
    queryKey: ['wallet'],
    queryFn: () => api<{ balance: number; transactions: WalletTxn[] }>('/users/wallet'),
    enabled: useIsLoggedIn(),
  });
}

export function useReferral() {
  return useQuery({
    queryKey: ['referral'],
    queryFn: () => api<{ code: string; reward: number; invited: number; earned: number; message: string }>('/users/referral'),
    enabled: useIsLoggedIn(),
  });
}

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ notifications: AppNotification[]; unread: number }>('/users/notifications'),
    enabled: useIsLoggedIn(),
    refetchInterval: 60_000,
  });
}

// ───────────── Orders ─────────────

export function useOrders() {
  return useQuery({
    queryKey: ['orders'],
    queryFn: () => api<{ orders: OrderListItem[]; hasMore: boolean }>('/orders?limit=50'),
    enabled: useIsLoggedIn(),
  });
}

const ACTIVE: Order['status'][] = ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'];

export function useOrder(id: string) {
  return useQuery({
    queryKey: ['order', id],
    queryFn: () => api<{ order: Order }>(`/orders/${id}`).then((r) => r.order),
    // live tracking: poll while the order is in progress
    refetchInterval: (q) => (q.state.data && ACTIVE.includes(q.state.data.status) ? 15_000 : false),
  });
}
