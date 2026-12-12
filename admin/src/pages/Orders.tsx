import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, qs } from '../api';
import { Badge, Button, Empty, ErrorState, Loading, PageHead, Pager, StatusBadge } from '../components/ui';
import { dateTime, deliveryWhen, isLate, NEXT_STEP, orderTotal, paymentText, phone, plural, rupees, weight } from '../format';
import { useNewOrderCount } from '../live';
import { href, useRoute } from '../router';
import { useShop } from '../shop';
import { toast } from '../toast';
import type { OrderListItem, OrderStatus } from '../types';

const FILTERS = [
  { key: 'active', label: 'To do', status: 'PLACED,CONFIRMED,PACKING,OUT_FOR_DELIVERY', sort: 'due' },
  { key: 'new', label: 'New', status: 'PLACED', sort: 'due' },
  { key: 'packing', label: 'Confirmed & packing', status: 'CONFIRMED,PACKING', sort: 'due' },
  { key: 'onway', label: 'Out for delivery', status: 'OUT_FOR_DELIVERY', sort: 'due' },
  { key: 'delivered', label: 'Delivered', status: 'DELIVERED', sort: 'newest' },
  { key: 'cancelled', label: 'Cancelled', status: 'CANCELLED', sort: 'newest' },
  { key: 'all', label: 'All orders', status: '', sort: 'newest' },
] as const;

const LIMIT = 20;

function setListQuery({ s, q, p }: { s: string; q?: string; p?: number }, replace = false) {
  const clean: Record<string, string> = {};
  if (s !== 'active') clean.s = s;
  if (q) clean.q = q;
  if (p && p > 1) clean.p = String(p);
  const target = href('orders', undefined, clean);
  if (replace) window.location.replace(target);
  else window.location.hash = target;
}

/** The list's address (filter, search, page), so "All orders" on the details page goes back to the same list. */
let listHash: string | null = null;
export const lastListHash = () => listHash;

export function useStatusChange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, note, refundTo }: { id: string; status: OrderStatus; note?: string; refundTo?: 'SOURCE' | 'WALLET'; done?: string }) =>
      api(`/admin/orders/${id}/status`, { method: 'PATCH', body: { status, note, refundTo } }),
    onSuccess: (_r, v) => {
      toast(v.done ?? 'Order updated');
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['order', v.id] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });
}

/** Asks before the steps that cannot be undone casually. */
export function confirmStep(order: Pick<OrderListItem, 'orderNumber' | 'paymentMethod' | 'paymentStatus' | 'payable'>, to: OrderStatus) {
  if (to !== 'DELIVERED') return true;
  const cash = order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID' && order.payable > 0;
  return window.confirm(`Mark order #${order.orderNumber} as delivered?${cash ? `\n\nCollect ${rupees(order.payable)} in cash.` : ''}`);
}

export function Orders() {
  const shop = useShop();
  const { query } = useRoute();
  const filter = FILTERS.find((f) => f.key === query.get('s')) ?? FILTERS[0];
  const search = query.get('q') ?? '';
  const page = Math.max(1, Number(query.get('p')) || 1);
  const [text, setText] = useState(search);
  const written = useRef(search);

  useEffect(() => {
    listHash = window.location.hash || href('orders');
  });

  // the search changed without typing (Back button, a link from Customers): show it in the box
  useEffect(() => {
    if (search !== written.current) {
      written.current = search;
      setText(search);
    }
  }, [search]);

  // search as you type, without a history entry per letter
  useEffect(() => {
    const value = text.trim();
    if (value === search) return;
    const t = setTimeout(() => {
      written.current = value;
      setListQuery({ s: filter.key, q: value }, true);
    }, 350);
    return () => clearTimeout(t);
  }, [text, search, filter.key]);

  const orders = useQuery({
    queryKey: ['orders', 'list', shop?.id, filter.key, search, page],
    queryFn: () =>
      api<{ orders: OrderListItem[]; total: number }>(
        `/admin/orders${qs({ storeId: shop?.id, status: filter.status, sort: filter.sort, search, page, limit: LIMIT })}`,
      ),
    refetchInterval: 20_000,
    enabled: !!shop,
    placeholderData: (prev) => prev,
  });
  const newCount = useNewOrderCount().data ?? 0;

  return (
    <>
      <PageHead title="Orders" sub="Updates every 20 seconds. New orders come first in “To do”." />

      <div className="toolbar">
        <input
          type="search"
          className="search"
          placeholder="Search order number or phone"
          aria-label="Search order number or phone"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div className="chips" role="tablist" aria-label="Order status">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={f.key === filter.key}
            className={`chip ${f.key === filter.key ? 'is-active' : ''}`}
            onClick={() => setListQuery({ s: f.key, q: search })}
          >
            {f.label}
            {f.key === 'new' && newCount > 0 ? <span className="chip-count">{newCount}</span> : null}
          </button>
        ))}
      </div>

      {orders.isPending ? (
        <Loading />
      ) : orders.error ? (
        <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
      ) : orders.data.orders.length === 0 ? (
        <Empty title={search ? 'No orders match this search' : filter.key === 'active' ? 'All done! No orders waiting.' : 'No orders here yet'}>
          {filter.key === 'active' ? 'New orders appear here by themselves. Keep this page open with sound on.' : null}
        </Empty>
      ) : (
        <>
          <p className="muted small list-count">{plural(orders.data.total, 'order')}</p>
          <ul className="order-list">
            {orders.data.orders.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </ul>
          <Pager page={page} limit={LIMIT} total={orders.data.total} onPage={(p) => setListQuery({ s: filter.key, q: search, p })} />
        </>
      )}
    </>
  );
}

function itemsSummary(o: OrderListItem) {
  return o.items.map((i) => `${i.productName} ${i.variantLabel} × ${i.quantity}`).join(', ');
}

function OrderCard({ order: o }: { order: OrderListItem }) {
  const step = NEXT_STEP[o.status];
  const change = useStatusChange();
  const a = o.addressSnapshot ?? {};
  const totalWeight = o.items.reduce((s, i) => s + i.grossWeightG * i.quantity, 0);
  const busy = change.isPending;
  return (
    <li className={`order-card ${o.status === 'PLACED' ? 'is-new' : ''}`}>
      <a className="order-card-main" href={href('orders', o.id)}>
        <div className="order-card-top">
          <span className="order-no">#{o.orderNumber}</span>
          <StatusBadge status={o.status} />
          {isLate(o) ? <Badge tone="bad">Late</Badge> : null}
          <span className="order-total">{rupees(orderTotal(o))}</span>
        </div>
        <div className="order-card-when">
          <strong>{deliveryWhen(o)}</strong>
          <span className="muted"> · placed {dateTime(o.createdAt).toLowerCase()}</span>
        </div>
        <div>
          {o.user.name || a.name || 'Customer'} · +91 {phone(o.user.phone)}
        </div>
        <div className="muted clamp">
          {plural(o.items.length, 'item')} ({weight(totalWeight)}): {itemsSummary(o)}
        </div>
        <div className="muted clamp">
          {[a.line1, a.line2, a.city, a.pincode].filter(Boolean).join(', ')} · {paymentText(o.paymentMethod, o.paymentStatus)}
        </div>
      </a>
      <div className="order-card-actions">
        {step ? (
          <Button
            kind="primary"
            small
            busy={busy}
            onClick={() => confirmStep(o, step.to) && change.mutate({ id: o.id, status: step.to, done: `#${o.orderNumber}: ${step.done.toLowerCase()}` })}
          >
            {step.label}
          </Button>
        ) : null}
        <a className="btn btn-ghost btn-small" href={href('orders', o.id)}>
          Details →
        </a>
      </div>
    </li>
  );
}
