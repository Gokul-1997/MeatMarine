import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api';
import { Empty, ErrorState, Loading, Toasts } from './components/ui';
import { phone } from './format';
import { useNewOrderCount } from './live';
import { Customers } from './pages/Customers';
import { Login } from './pages/Login';
import { Offers } from './pages/Offers';
import { OrderDetailPage } from './pages/OrderDetail';
import { Orders } from './pages/Orders';
import { Products } from './pages/Products';
import { Stock } from './pages/Stock';
import { Today } from './pages/Today';
import { href, useRoute, type Page } from './router';
import { clearSession, getSession, isStaff, useSession } from './session';
import { chooseShop, useShop, useShops } from './shop';
import { chime, setSoundOn, unlockSound, useSound } from './sound';
import emblem from './assets/emblem.png';

const TITLE = 'Meat & Marine admin';

const NAV: { page: Page; label: string; adminOnly?: boolean }[] = [
  { page: 'today', label: 'Today' },
  { page: 'orders', label: 'Orders' },
  { page: 'stock', label: 'Stock' },
  { page: 'products', label: 'Products', adminOnly: true },
  { page: 'offers', label: 'Offers & banners', adminOnly: true },
  { page: 'customers', label: 'Customers', adminOnly: true },
];

export function App() {
  const session = useSession();
  const queryClient = useQueryClient();
  const loggedIn = !!session && isStaff(session.user.role);

  // a new login starts with nothing cached from the last one
  useEffect(() => {
    if (!loggedIn) {
      queryClient.clear();
      document.title = TITLE;
    }
  }, [loggedIn, queryClient]);

  return loggedIn ? <Shell /> : <Login />;
}

async function logOut() {
  const refreshToken = getSession()?.refreshToken;
  clearSession();
  if (refreshToken) await api('/auth/logout', { body: { refreshToken }, auth: false }).catch(() => undefined);
}

/** Plays the chime and refreshes the lists when the number of new orders goes up. */
function useNewOrderAlert() {
  const { data } = useNewOrderCount();
  const queryClient = useQueryClient();
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (data === undefined) return;
    if (last.current !== null && data > last.current) {
      chime();
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    }
    last.current = data;
    document.title = data > 0 ? `(${data}) New order${data === 1 ? '' : 's'} · ${TITLE}` : TITLE;
  }, [data, queryClient]);
  return data ?? 0;
}

function SoundButton() {
  const sound = useSound();
  const label = { on: '🔔 Sound on', blocked: '🔔 Allow sound', off: '🔕 Sound off' }[sound];
  const tip = {
    on: 'A sound plays when a new order comes in. Click to turn it off.',
    blocked: 'Your browser needs one click on this page before it can play the new-order sound.',
    off: 'No sound for new orders. Click to turn it on.',
  }[sound];
  return (
    <button
      type="button"
      className={`chip-btn ${sound === 'on' ? 'is-on' : ''} ${sound === 'blocked' ? 'is-blocked' : ''}`}
      onClick={() => (sound === 'blocked' ? unlockSound() : setSoundOn(sound === 'off'))}
      aria-pressed={sound !== 'off'}
      title={tip}
    >
      {label}
    </button>
  );
}

function Shell() {
  const session = useSession()!;
  const route = useRoute();
  const shops = useShops();
  const shop = useShop();
  const newOrders = useNewOrderAlert();
  const isAdmin = session.user.role === 'ADMIN';
  const nav = NAV.filter((n) => isAdmin || !n.adminOnly);

  // browsers allow sound only after a click on the page
  useEffect(() => {
    const unlock = () => unlockSound();
    document.addEventListener('pointerdown', unlock);
    return () => document.removeEventListener('pointerdown', unlock);
  }, []);

  // staff access taken away while logged in
  useEffect(() => {
    if (shops.error instanceof ApiError && shops.error.status === 403) clearSession('This number no longer has admin access.');
  }, [shops.error]);

  const allowed = nav.some((n) => n.page === route.page);
  const page = allowed ? route.page : 'today';

  let content;
  if (shops.isPending) content = <Loading />;
  else if (shops.error) content = <ErrorState error={shops.error} onRetry={() => void shops.refetch()} />;
  else if (!shop) content = <Empty title="No shop is set up yet">Add the shop on the server first (STORE_… settings, then npm run store:sync).</Empty>;
  else
    content = (
      <>
        {page === 'today' && <Today />}
        {page === 'orders' && (route.id ? <OrderDetailPage id={route.id} /> : <Orders />)}
        {page === 'stock' && <Stock />}
        {page === 'products' && <Products />}
        {page === 'offers' && <Offers />}
        {page === 'customers' && <Customers />}
      </>
    );

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href={href('today')}>
          <img src={emblem} alt="" width={36} height={36} />
          <span>
            <strong>Meat &amp; Marine</strong>
            <small>Shop admin</small>
          </span>
        </a>
        <div className="topbar-right">
          {shops.data && shops.data.length > 1 ? (
            <select className="shop-select" aria-label="Shop" value={shop?.id} onChange={(e) => chooseShop(e.target.value)}>
              {shops.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : null}
          <SoundButton />
          <div className="who">
            <span className="who-name">{session.user.name || `+91 ${phone(session.user.phone)}`}</span>
            <button type="button" className="link" onClick={() => void logOut()}>
              Log out
            </button>
          </div>
        </div>
      </header>
      <nav className="tabs" aria-label="Sections">
        {nav.map((n) => (
          <a key={n.page} href={href(n.page)} className={`tab ${page === n.page ? 'is-active' : ''}`} aria-current={page === n.page ? 'page' : undefined}>
            {n.label}
            {n.page === 'orders' && newOrders > 0 ? <span className="tab-count">{newOrders} new</span> : null}
          </a>
        ))}
      </nav>
      <main className="page">{content}</main>
      <Toasts />
    </div>
  );
}
