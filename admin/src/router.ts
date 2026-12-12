import { useSyncExternalStore } from 'react';

/** Pages live after the # (…/admin#/orders/abc?s=PLACED), so the server only ever serves one page. */
export type Page = 'today' | 'orders' | 'stock' | 'products' | 'offers' | 'customers';

export interface Route {
  page: Page;
  id?: string;
  query: URLSearchParams;
}

const PAGES: Page[] = ['today', 'orders', 'stock', 'products', 'offers', 'customers'];

function parse(hash: string): Route {
  const [path, search = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page, id] = path.split('/');
  const query = new URLSearchParams(search);
  return PAGES.includes(page as Page) ? { page: page as Page, id: id ? decodeURIComponent(id) : undefined, query } : { page: 'today', query };
}

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parse(hash);
}

export function href(page: Page, id?: string, query?: Record<string, string>) {
  const search = query ? new URLSearchParams(query).toString() : '';
  return `#/${page}${id ? `/${encodeURIComponent(id)}` : ''}${search ? `?${search}` : ''}`;
}

export function navigate(page: Page, id?: string, query?: Record<string, string>) {
  window.location.hash = href(page, id, query);
}
