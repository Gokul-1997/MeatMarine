import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useShop } from './shop';

/** Number of new (not yet confirmed) orders, checked every 20 seconds even when the tab is in the background. */
export function useNewOrderCount() {
  const shop = useShop();
  return useQuery({
    queryKey: ['orders', 'new-count', shop?.id],
    queryFn: () => api<{ total: number }>(`/admin/orders?status=PLACED&limit=1&storeId=${shop!.id}`).then((r) => r.total),
    refetchInterval: 20_000,
    refetchIntervalInBackground: true,
    enabled: !!shop,
  });
}
