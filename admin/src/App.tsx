import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BellRing,
  Boxes,
  ChevronDown,
  Fish,
  GalleryHorizontalEnd,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu as MenuIcon,
  ShoppingBag,
  Store as StoreIcon,
  TicketPercent,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, ApiError } from './api';
import { Avatar, EmptyState, ErrorState, IconButton, Menu, PageLoading, SearchInput, Toasts, type Icon } from './components/ui';
import { phone } from './format';
import { useNewOrderCount } from './live';
import { Banners } from './pages/Banners';
import { Categories } from './pages/Categories';
import { Coupons } from './pages/Coupons';
import { Customers } from './pages/Customers';
import { Login } from './pages/Login';
import { OrderDetailPage } from './pages/OrderDetail';
import { Orders } from './pages/Orders';
import { ProductEditor } from './pages/ProductEditor';
import { Products } from './pages/Products';
import { Stock } from './pages/Stock';
import { Today } from './pages/Today';
import { href, navigate, useRoute, type Page } from './router';
import { clearSession, getSession, isStaff, useSession } from './session';
import { chooseShop, useShop, useShops } from './shop';
import { chime, setSoundOn, unlockSound, useSound } from './sound';
import emblem from './assets/emblem.png';

const TITLE = 'Meat & Marine admin';

interface NavItem {
  page: Page;
  label: string;
  icon: Icon;
  adminOnly?: boolean;
}

const NAV: { label: string; items: NavItem[] }[] = [
  { label: 'Overview', items: [{ page: 'today', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    label: 'Sales',
    items: [
      { page: 'orders', label: 'Orders', icon: ShoppingBag },
      { page: 'customers', label: 'Customers', icon: Users, adminOnly: true },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      { page: 'products', label: 'Products', icon: Fish, adminOnly: true },
      { page: 'categories', label: 'Categories', icon: LayoutGrid, adminOnly: true },
      { page: 'stock', label: 'Stock', icon: Boxes },
    ],
  },
  {
    label: 'Marketing',
    items: [
      { page: 'banners', label: 'Banners', icon: GalleryHorizontalEnd, adminOnly: true },
      { page: 'coupons', label: 'Coupons', icon: TicketPercent, adminOnly: true },
    ],
  },
];

const ROLE_LABEL: Record<string, string> = { ADMIN: 'Owner', STORE_MANAGER: 'Shop manager' };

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
  const tip = {
    on: 'New-order sound is on. Click to turn it off.',
    blocked: 'Click once so the browser can play the new-order sound.',
    off: 'New-order sound is off. Click to turn it on.',
  }[sound];
  return (
    <button
      type="button"
      className={`topbar-btn sound-btn is-${sound}`}
      onClick={() => (sound === 'blocked' ? unlockSound() : setSoundOn(sound === 'off'))}
      aria-pressed={sound !== 'off'}
      title={tip}
      aria-label={tip}
    >
      {sound === 'off' ? <VolumeX aria-hidden size={18} /> : <Volume2 aria-hidden size={18} />}
      <span className="sound-label">{sound === 'on' ? 'Sound on' : sound === 'blocked' ? 'Allow sound' : 'Sound off'}</span>
    </button>
  );
}

/** Search box in the top bar: finds orders by number or phone from any page. */
function GlobalSearch() {
  const [text, setText] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q) return;
    navigate('orders', undefined, { s: 'all', q });
    setText('');
  }
  return (
    <form className="global-search" role="search" onSubmit={submit}>
      <SearchInput value={text} onChange={setText} placeholder="Search orders by number or phone" shortcut />
    </form>
  );
}

function ShopPicker() {
  const shops = useShops();
  const shop = useShop();
  if (!shop) return null;
  const many = (shops.data?.length ?? 0) > 1;
  return (
    <div className="shop-card">
      <span className="shop-card-icon" aria-hidden>
        <StoreIcon size={16} strokeWidth={2} />
      </span>
      <div className="shop-card-text">
        {many ? (
          <select className="shop-select" aria-label="Shop" value={shop.id} onChange={(e) => chooseShop(e.target.value)}>
            {shops.data!.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <strong title={shop.name}>{shop.name}</strong>
        )}
        <span className={`shop-status ${shop.isActive ? 'is-open' : ''}`}>
          <span className="shop-status-dot" aria-hidden />
          {shop.isActive ? `Delivering within ${shop.deliveryRadiusKm} km` : 'Not taking orders'}
        </span>
      </div>
    </div>
  );
}

function Shell() {
  const session = useSession()!;
  const route = useRoute();
  const shops = useShops();
  const shop = useShop();
  const newOrders = useNewOrderAlert();
  const [navOpen, setNavOpen] = useState(false);
  const isAdmin = session.user.role === 'ADMIN';
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((n) => isAdmin || !n.adminOnly) })).filter((g) => g.items.length);
  const allowed = groups.some((g) => g.items.some((n) => n.page === route.page));
  const page = allowed ? route.page : 'today';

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

  // a new page starts at the top, with the phone menu closed
  useEffect(() => {
    setNavOpen(false);
    window.scrollTo({ top: 0 });
  }, [page, route.id]);

  let content;
  if (shops.isPending) content = <PageLoading stats />;
  else if (shops.error) content = <ErrorState error={shops.error} onRetry={() => void shops.refetch()} />;
  else if (!shop)
    content = (
      <EmptyState icon={StoreIcon} title="No shop is set up yet">
        Add the shop on the server first (the STORE_… settings, then npm run store:sync).
      </EmptyState>
    );
  else
    content = (
      <>
        {page === 'today' && <Today />}
        {page === 'orders' && (route.id ? <OrderDetailPage id={route.id} /> : <Orders />)}
        {page === 'stock' && <Stock />}
        {page === 'products' && (route.id ? <ProductEditor key={route.id} id={route.id} /> : <Products />)}
        {page === 'categories' && <Categories />}
        {page === 'banners' && <Banners />}
        {page === 'coupons' && <Coupons />}
        {page === 'customers' && <Customers />}
      </>
    );

  const name = session.user.name || `+91 ${phone(session.user.phone)}`;

  return (
    <div className={`app ${navOpen ? 'nav-open' : ''}`}>
      <aside className="sidebar" aria-label="Main menu">
        <div className="sidebar-head">
          <a className="brand" href={href('today')}>
            <img src={emblem} alt="" width={36} height={36} />
            <span className="brand-text">
              <strong>Meat &amp; Marine</strong>
              <small>Shop admin</small>
            </span>
          </a>
          <IconButton icon={X} label="Close menu" className="sidebar-close" onClick={() => setNavOpen(false)} />
        </div>
        <nav className="nav">
          {groups.map((g) => (
            <div className="nav-group" key={g.label}>
              <div className="nav-label">{g.label}</div>
              {g.items.map((n) => (
                <a key={n.page} href={href(n.page)} className={`nav-item ${page === n.page ? 'is-active' : ''}`} aria-current={page === n.page ? 'page' : undefined}>
                  <n.icon aria-hidden size={18} strokeWidth={2} />
                  <span>{n.label}</span>
                  {n.page === 'orders' && newOrders > 0 ? <span className="nav-count">{newOrders}</span> : null}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <ShopPicker />
        </div>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} aria-hidden />

      <div className="main">
        <header className="topbar">
          <IconButton icon={MenuIcon} label="Open menu" className="menu-btn" onClick={() => setNavOpen(true)} />
          <a className="topbar-brand" href={href('today')} aria-label="Dashboard">
            <img src={emblem} alt="" width={30} height={30} />
          </a>
          <GlobalSearch />
          <div className="topbar-actions">
            <SoundButton />
            <a
              className={`topbar-btn bell ${newOrders > 0 ? 'has-new' : ''}`}
              href={href('orders', undefined, { s: 'new' })}
              title={newOrders > 0 ? `${newOrders} new order${newOrders === 1 ? '' : 's'} to confirm` : 'No new orders'}
              aria-label={newOrders > 0 ? `${newOrders} new orders to confirm` : 'No new orders'}
            >
              {newOrders > 0 ? <BellRing aria-hidden size={18} /> : <Bell aria-hidden size={18} />}
              {newOrders > 0 ? <span className="bell-count">{newOrders > 99 ? '99+' : newOrders}</span> : null}
            </a>
            <Menu
              trigger={(open, toggle) => (
                <button type="button" className={`user-btn ${open ? 'is-open' : ''}`} onClick={toggle} aria-haspopup="menu" aria-expanded={open}>
                  <Avatar name={session.user.name} phone={session.user.phone} size={32} />
                  <span className="user-text">
                    <strong>{name}</strong>
                    <small>{ROLE_LABEL[session.user.role] ?? 'Staff'}</small>
                  </span>
                  <ChevronDown aria-hidden size={16} className="user-chevron" />
                </button>
              )}
              items={[
                {
                  heading: (
                    <>
                      <strong>{name}</strong>
                      <span>
                        +91 {phone(session.user.phone)} · {ROLE_LABEL[session.user.role] ?? 'Staff'}
                      </span>
                    </>
                  ),
                },
                'divider',
                { label: 'Log out', icon: LogOut, onSelect: () => void logOut(), danger: true },
              ]}
            />
          </div>
        </header>
        <main className="content" id="content">
          {content}
        </main>
      </div>
      <Toasts />
    </div>
  );
}
