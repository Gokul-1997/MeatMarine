import { useQuery } from '@tanstack/react-query';
import { api, qs } from './api';
import { useShop } from './shop';
import type { Category, Dashboard, Product } from './types';

/** Today's numbers for the chosen shop; also gives the order counts on the Orders tabs. */
export function useDashboard() {
  const shop = useShop();
  return useQuery({
    queryKey: ['dashboard', shop?.id],
    queryFn: () => api<Dashboard>(`/admin/dashboard${qs({ storeId: shop?.id })}`),
    refetchInterval: 30_000,
    enabled: !!shop,
  });
}

/** Every product, hidden ones too, with the packs in stock at the chosen shop. */
export function useProducts() {
  const shop = useShop();
  return useQuery({
    queryKey: ['products', shop?.id],
    queryFn: () => api<{ products: Product[] }>(`/admin/products${qs({ storeId: shop?.id })}`).then((r) => r.products),
    enabled: !!shop,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => api<{ categories: Category[] }>('/admin/categories').then((r) => r.categories),
    staleTime: 60_000,
  });
}
