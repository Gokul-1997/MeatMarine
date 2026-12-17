import { useState } from 'react';
import { ArrowRight, BellRing, ChartColumn, IndianRupee, PackageCheck, Receipt, ShoppingBag, Table2, Timer, TriangleAlert, Trophy } from 'lucide-react';
import { Badge, Callout, Card, EmptyState, ErrorState, LinkButton, PageHeader, PageLoading, Segmented, Stat } from '../components/ui';
import { ProductThumb } from '../components/Thumb';
import { SalesChart, SalesTable } from '../components/SalesChart';
import { greeting, longDate, phone, plural, rupees, rupeesRound } from '../format';
import { useDashboard } from '../queries';
import { href } from '../router';
import { useSession } from '../session';
import { useShop } from '../shop';

export function Today() {
  const shop = useShop();
  const session = useSession();
  const q = useDashboard();
  const [view, setView] = useState<'chart' | 'table'>('chart');

  if (q.isPending) return <PageLoading stats />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  const d = q.data;
  const open = d.openByStatus ?? {};
  const waiting = open.PLACED ?? 0;
  const packing = (open.CONFIRMED ?? 0) + (open.PACKING ?? 0);
  const onWay = open.OUT_FOR_DELIVERY ?? 0;
  const toDo = waiting + packing + onWay;
  const trend = d.trend ?? [];
  const yesterday = trend.length >= 2 ? trend[trend.length - 2] : null;
  const firstName = session?.user.name?.trim().split(/\s+/)[0];

  const pipeline = [
    { label: 'New', hint: 'waiting for you to confirm', value: waiting, to: href('orders', undefined, { s: 'new' }), tone: 'brand' },
    { label: 'Confirmed & packing', hint: 'being made ready', value: packing, to: href('orders', undefined, { s: 'packing' }), tone: 'warning' },
    { label: 'Out for delivery', hint: 'on the way', value: onWay, to: href('orders', undefined, { s: 'onway' }), tone: 'violet' },
    { label: 'Delivered', hint: 'of today’s orders', value: d.byStatus.DELIVERED ?? 0, to: href('orders', undefined, { s: 'delivered' }), tone: 'success' },
    { label: 'Cancelled', hint: 'of today’s orders', value: d.byStatus.CANCELLED ?? 0, to: href('orders', undefined, { s: 'cancelled' }), tone: 'danger' },
  ];

  return (
    <>
      <PageHeader
        title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        description={
          <>
            {longDate()} · {shop?.name} · <span className="live-dot" aria-hidden /> updates every 30 seconds
          </>
        }
        actions={
          <LinkButton kind="primary" href={href('orders')} iconRight={ArrowRight}>
            Open orders
          </LinkButton>
        }
      />

      {waiting > 0 ? (
        <Callout
          tone="brand"
          icon={BellRing}
          title={`${plural(waiting, 'new order')} waiting for you`}
          action={
            <LinkButton size="sm" kind="primary" href={href('orders', undefined, { s: 'new' })}>
              Confirm now
            </LinkButton>
          }
        >
          Customers see “Order placed” until you confirm. Confirm soon so they know you have it.
        </Callout>
      ) : null}

      <div className="stats">
        <Stat
          label="Sales today"
          value={rupeesRound(d.revenue)}
          icon={IndianRupee}
          tone="success"
          hint={yesterday ? `Yesterday ${rupeesRound(yesterday.revenue)}` : 'Cancelled and unpaid orders not counted'}
        />
        <Stat label="Orders today" value={d.orders.toLocaleString('en-IN')} icon={ShoppingBag} tone="info" hint={yesterday ? `Yesterday ${yesterday.orders}` : 'Placed since midnight'} />
        <Stat label="Average order" value={d.orders ? rupeesRound(d.revenue / d.orders) : '—'} icon={Receipt} tone="violet" hint="Sales ÷ orders today" />
        <Stat
          label="To do now"
          value={toDo.toLocaleString('en-IN')}
          icon={Timer}
          tone={waiting > 0 ? 'brand' : 'warning'}
          href={href('orders')}
          hint={toDo ? `${waiting} new · ${packing} packing · ${onWay} on the way` : 'All caught up'}
        />
      </div>

      <Card title="Orders in progress" description="Open orders whatever day they were placed; delivered and cancelled are for today." flush>
        <div className="pipeline">
          {pipeline.map((p) => (
            <a key={p.label} href={p.to} className={`pipe pipe-${p.tone} ${p.value > 0 ? 'has-value' : ''}`}>
              <span className="pipe-value">{p.value}</span>
              <span className="pipe-label">{p.label}</span>
              <span className="pipe-hint">{p.hint}</span>
            </a>
          ))}
        </div>
      </Card>

      <div className="dash-grid">
        <Card
          className="dash-chart"
          title="Sales, last 14 days"
          description="Each day’s orders, without cancelled or unpaid ones"
          actions={
            <Segmented
              label="Show as"
              value={view}
              onChange={setView}
              options={[
                { key: 'chart', label: 'Chart', icon: ChartColumn },
                { key: 'table', label: 'Table', icon: Table2 },
              ]}
            />
          }
        >
          {trend.length === 0 ? (
            <EmptyState compact icon={ChartColumn} title="Update the server to see the sales chart" />
          ) : view === 'chart' ? (
            <SalesChart data={trend} />
          ) : (
            <SalesTable data={trend} />
          )}
        </Card>

        <Card
          title="Running low"
          description="3 packs or fewer at this shop"
          actions={
            <a className="card-link" href={href('stock', undefined, { show: 'low' })}>
              Update stock
            </a>
          }
          flush
        >
          {d.lowStock.length === 0 ? (
            <EmptyState compact icon={PackageCheck} title="Everything is well stocked">
              No item has 3 or fewer packs left.
            </EmptyState>
          ) : (
            <ul className="list">
              {d.lowStock.slice(0, 8).map((i) => (
                <li key={`${i.storeId}-${i.variantId}`} className="list-row">
                  <ProductThumb imageUrl={i.imageUrl} slug={i.slug} kind={i.kind} size={36} />
                  <span className="list-main">
                    <strong>{i.product}</strong>
                    <span className="muted">{i.variant}</span>
                  </span>
                  {i.quantity === 0 ? <Badge tone="danger">Sold out</Badge> : <Badge tone="warning">{i.quantity} left</Badge>}
                </li>
              ))}
            </ul>
          )}
          {d.lowStock.length > 8 ? <p className="list-more">and {d.lowStock.length - 8} more</p> : null}
          {d.pendingStockAlerts > 0 ? (
            <p className="list-note">
              <TriangleAlert aria-hidden size={14} /> {plural(d.pendingStockAlerts, 'customer')} asked to be told when an item is back. They get a message as soon as you add stock.
            </p>
          ) : null}
        </Card>

        <Card title="Best sellers" description="Last 7 days, by sales" flush>
          {!d.topProducts || d.topProducts.length === 0 ? (
            <EmptyState compact icon={Trophy} title="No sales in the last 7 days" />
          ) : (
            <ol className="list">
              {d.topProducts.map((p, i) => (
                <li key={p.productId} className="list-row">
                  <span className="rank">{i + 1}</span>
                  <ProductThumb imageUrl={p.imageUrl} slug={p.slug} kind={p.kind} size={36} />
                  <span className="list-main">
                    <strong>{p.name}</strong>
                    <span className="muted">{plural(p.quantity, 'pack')} sold</span>
                  </span>
                  <span className="list-value">{rupees(p.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        {shop ? (
          <Card title="Your shop" description="From the server settings (STORE_… in backend/.env)">
            <dl className="facts">
              <div>
                <dt>Name</dt>
                <dd>{shop.name}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>{shop.address}</dd>
              </div>
              <div>
                <dt>Delivery area</dt>
                <dd>Within {shop.deliveryRadiusKm} km of the shop</dd>
              </div>
              <div>
                <dt>Phone in the app</dt>
                <dd>+91 {phone(shop.phone)}</dd>
              </div>
            </dl>
          </Card>
        ) : null}
      </div>
    </>
  );
}
