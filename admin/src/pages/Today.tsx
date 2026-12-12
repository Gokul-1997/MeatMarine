import { useQuery } from '@tanstack/react-query';
import { api, qs } from '../api';
import { Badge, Card, ErrorState, Loading, PageHead } from '../components/ui';
import { dayName, phone, plural, rupees } from '../format';
import { href } from '../router';
import { useShop } from '../shop';
import type { Dashboard } from '../types';

export function Today() {
  const shop = useShop();
  const q = useQuery({
    queryKey: ['dashboard', shop?.id],
    queryFn: () => api<Dashboard>(`/admin/dashboard${qs({ storeId: shop?.id })}`),
    refetchInterval: 30_000,
    enabled: !!shop,
  });

  if (q.isPending) return <Loading />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const open = d.openByStatus ?? {};
  const tiles = [
    { label: 'New orders', value: open.PLACED ?? 0, note: 'waiting for you to confirm', to: href('orders', undefined, { s: 'new' }), alert: (open.PLACED ?? 0) > 0 },
    { label: 'Being packed', value: (open.CONFIRMED ?? 0) + (open.PACKING ?? 0), note: 'confirmed or packing', to: href('orders', undefined, { s: 'packing' }) },
    { label: 'Out for delivery', value: open.OUT_FOR_DELIVERY ?? 0, note: 'on the way', to: href('orders', undefined, { s: 'onway' }) },
    { label: 'Delivered today', value: d.byStatus.DELIVERED ?? 0, note: 'of the orders placed today', to: href('orders', undefined, { s: 'delivered' }) },
    { label: 'Cancelled today', value: d.byStatus.CANCELLED ?? 0, note: 'of the orders placed today', to: href('orders', undefined, { s: 'cancelled' }) },
  ];

  return (
    <>
      <PageHead title="Today" sub={`${dayName(d.date) === 'today' ? 'Orders placed today' : d.date} · updates every 30 seconds`} />

      <section className="hero card">
        <span className="hero-label">Sales today</span>
        <span className="hero-value">{rupees(Math.round(d.revenue / 100) * 100)}</span>
        <span className="muted">
          from {plural(d.orders, 'order')} placed today (cancelled and unpaid orders not counted)
        </span>
      </section>

      <div className="tiles">
        {tiles.map((t) => (
          <a key={t.label} className={`tile ${t.alert ? 'tile-alert' : ''}`} href={t.to}>
            <span className="tile-label">{t.label}</span>
            <span className="tile-value">{t.value.toLocaleString('en-IN')}</span>
            <span className="tile-note">{t.note}</span>
          </a>
        ))}
      </div>

      <div className="grid-2">
        <Card title="Running low" action={<a href={href('stock')}>Update stock →</a>}>
          {d.lowStock.length === 0 ? (
            <p className="muted">Everything has more than 3 left.</p>
          ) : (
            <ul className="rows">
              {d.lowStock.map((i) => (
                <li key={`${i.storeId}-${i.variantId}`} className="row">
                  <span>
                    <strong>{i.product}</strong> <span className="muted">· {i.variant}</span>
                  </span>
                  {i.quantity === 0 ? <Badge tone="bad">Sold out</Badge> : <Badge tone="warn">{i.quantity} left</Badge>}
                </li>
              ))}
            </ul>
          )}
          {d.pendingStockAlerts > 0 ? (
            <p className="muted small">
              {plural(d.pendingStockAlerts, 'customer')} asked to be told when an item is back. They get a message when you add stock.
            </p>
          ) : null}
        </Card>

        {shop ? (
          <Card title="Your shop">
            <dl className="facts">
              <dt>Name</dt>
              <dd>{shop.name}</dd>
              <dt>Address</dt>
              <dd>{shop.address}</dd>
              <dt>Delivery area</dt>
              <dd>Within {shop.deliveryRadiusKm} km of the shop</dd>
              <dt>Phone in the app</dt>
              <dd>+91 {phone(shop.phone)}</dd>
            </dl>
            <p className="muted small">These come from the server settings (STORE_… in backend/.env).</p>
          </Card>
        ) : null}
      </div>
    </>
  );
}
