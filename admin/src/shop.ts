import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { Store } from './types';

/** The shops this login can manage (a store manager sees only their own). */
export function useShops() {
  return useQuery({
    queryKey: ['stores'],
    queryFn: () => api<{ stores: Store[] }>('/admin/stores').then((r) => r.stores),
    staleTime: 5 * 60_000,
  });
}

const KEY = 'mm-admin-store';
const listeners = new Set<() => void>();

export function chooseShop(id: string) {
  localStorage.setItem(KEY, id);
  for (const l of listeners) l();
}

/** The shop picked in the header (the first one until another is picked). */
export function useShop(): Store | undefined {
  const { data } = useShops();
  const saved = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => localStorage.getItem(KEY),
  );
  return data?.find((s) => s.id === saved) ?? data?.[0];
}
