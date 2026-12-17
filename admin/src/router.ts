import { useSyncExternalStore } from 'react';

/** Pages live after the # (…/admin#/orders/abc?s=PLACED), so the server only ever serves one page. */
export type Page = 'today' | 'orders' | 'stock' | 'products' | 'categories' | 'banners' | 'coupons' | 'customers';

export interface Route {
  page: Page;
  id?: string;
  query: URLSearchParams;
}

const PAGES: Page[] = ['today', 'orders', 'stock', 'products', 'categories', 'banners', 'coupons', 'customers'];
/** Addresses from the older panel keep working. */
const RENAMED: Record<string, Page> = { offers: 'banners', dashboard: 'today' };

function parse(hash: string): Route {
  const [path, search = ''] = hash.replace(/^#\/?/, '').split('?');
  const [name, id] = path.split('/');
  const page = RENAMED[name] ?? name;
  const query = new URLSearchParams(search);
  return PAGES.includes(page as Page) ? { page: page as Page, id: id ? decodeURIComponent(id) : undefined, query } : { page: 'today', query };
}

/** Asked before leaving a page with unsaved changes (see unsaved.ts). */
let leaveGuard: (() => boolean) | null = null;
export function setLeaveGuard(guard: (() => boolean) | null) {
  leaveGuard = guard;
}

let lastHash = typeof window === 'undefined' ? '' : window.location.hash;

function subscribe(listener: () => void) {
  const onChange = () => {
    if (leaveGuard && window.location.hash !== lastHash && !leaveGuard()) {
      // stay: put the old address back without a new history entry
      window.history.replaceState(null, '', lastHash || '#/');
      return;
    }
    lastHash = window.location.hash;
    listener();
  };
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => (leaveGuard ? lastHash : window.location.hash));
  return parse(hash);
}

export function href(page: Page, id?: string, query?: Record<string, string>) {
  const search = query ? new URLSearchParams(query).toString() : '';
  return `#/${page}${id ? `/${encodeURIComponent(id)}` : ''}${search ? `?${search}` : ''}`;
}

export function navigate(page: Page, id?: string, query?: Record<string, string>, replace = false) {
  const target = href(page, id, query);
  if (replace) window.location.replace(target);
  else window.location.hash = target;
}
