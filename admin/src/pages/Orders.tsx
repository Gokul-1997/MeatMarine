import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, ClipboardList, SearchX } from 'lucide-react';
import { api, errorText, qs } from '../api';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Pager, SearchInput, Skeleton, StatusBadge, Tabs, useConfirm } from '../components/ui';
import { dateTime, dateTimeInline, deliveryWhen, isLate, NEXT_STEP, orderTotal, paymentText, phone, plural, rupees, weight } from '../format';
import { useDashboard } from '../queries';
import { href, navigate, useRoute } from '../router';
import { useShop } from '../shop';
import { toast } from '../toast';
import type { OrderListItem, OrderStatus } from '../types';

const FILTERS = [
  { key: 'active', label: 'To do', status: 'PLACED,CONFIRMED,PACKING,OUT_FOR_DELIVERY', sort: 'due' },
  { key: 'new', label: 'New', status: 'PLACED', sort: 'due' },
  { key: 'packing', label: 'Packing', status: 'CONFIRMED,PACKING', sort: 'due' },
  { key: 'onway', label: 'Out for delivery', status: 'OUT_FOR_DELIVERY', sort: 'due' },
  { key: 'delivered', label: 'Delivered', status: 'DELIVERED', sort: 'newest' },
  { key: 'cancelled', label: 'Cancelled', status: 'CANCELLED', sort: 'newest' },
  { key: 'all', label: 'All orders', status: '', sort: 'newest' },
] as const;
type FilterKey = (typeof FILTERS)[number]['key'];

const LIMIT = 20;

function setListQuery({ s, q, p }: { s: string; q?: string; p?: number }, replace = false) {
  const clean: Record<string, string> = {};
  if (s !== 'active') clean.s = s;
  if (q) clean.q = q;
  if (p && p > 1) clean.p = String(p);
  navigate('orders', undefined, clean, replace);
}

/** The list's address (filter, search, page), so "Orders" on the details page goes back to the same list. */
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

type Ask = ReturnType<typeof useConfirm>[1];

/** Moves an order to its next step; asks first before "delivered" (and says how much cash to collect). */
export function useNextStep() {
  const change = useStatusChange();
  const [dialog, ask] = useConfirm();
  async function run(o: Pick<OrderListItem, 'id' | 'orderNumber' | 'status' | 'paymentMethod' | 'paymentStatus' | 'payable'>, askFn: Ask = ask) {
    const step = NEXT_STEP[o.status];
    if (!step) return;
    if (step.to === 'DELIVERED') {
      const cash = o.paymentMethod === 'COD' && o.paymentStatus !== 'PAID' && o.payable > 0;
      const ok = await askFn({
        title: `Mark order #${o.orderNumber} delivered?`,
        body: cash ? (
          <p>
            Collect <strong>{rupees(o.payable)}</strong> in cash from the customer.
          </p>
        ) : (
          <p>The customer gets a message that the order was delivered.</p>
        ),
        confirmLabel: cash ? `Collected ${rupees(o.payable)}` : 'Mark delivered',
      });
      if (!ok) return;
    }
    change.mutate({ id: o.id, status: step.to, done: `#${o.orderNumber}: ${step.done.toLowerCase()}` });
  }
  return { run, dialog, change };
}

export function Orders() {
  const shop = useShop();
  const { query } = useRoute();
  const filter = FILTERS.find((f) => f.key === query.get('s')) ?? FILTERS[0];
  const search = query.get('q') ?? '';
  const page = Math.max(1, Number(query.get('p')) || 1);
  const [text, setText] = useState(search);
  const written = useRef(search);
  const dash = useDashboard();
  const next = useNextStep();

  useEffect(() => {
    listHash = window.location.hash || href('orders');
  });

  // the search changed without typing (Back button, the search at the top): show it in the box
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

  const open = dash.data?.openByStatus ?? {};
  const counts: Partial<Record<FilterKey, number>> = dash.data
    ? {
        active: (open.PLACED ?? 0) + (open.CONFIRMED ?? 0) + (open.PACKING ?? 0) + (open.OUT_FOR_DELIVERY ?? 0),
        new: open.PLACED ?? 0,
        packing: (open.CONFIRMED ?? 0) + (open.PACKING ?? 0),
        onway: open.OUT_FOR_DELIVERY ?? 0,
      }
    : {};

  return (
    <>
      <PageHeader title="Orders" description="New orders appear here by themselves. Keep this page open with the sound on." />

      <Card flush className="list-card">
        <div className="list-toolbar">
          <Tabs
            label="Order status"
            value={filter.key}
            onChange={(k) => setListQuery({ s: k, q: search })}
            items={FILTERS.map((f) => ({ key: f.key, label: f.label, count: counts[f.key], alert: f.key === 'new' }))}
          />
          <div className="list-toolbar-row">
            <SearchInput value={text} onChange={setText} placeholder="Order number or customer phone" />
            {orders.data ? <span className="list-total">{plural(orders.data.total, 'order')}</span> : null}
          </div>
        </div>

        {orders.isPending ? (
          <div className="card-body skeleton-rows">
            {[0, 1, 2, 3, 4].map((i) => (
              <div className="skeleton-row" key={i}>
                <Skeleton width={110} height={16} />
                <div className="skeleton-lines">
                  <Skeleton width="45%" />
                  <Skeleton width="30%" height={12} />
                </div>
                <Skeleton width={80} height={24} radius={999} />
              </div>
            ))}
          </div>
        ) : orders.error ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : orders.data.orders.length === 0 ? (
          search ? (
            <EmptyState icon={SearchX} title="No orders match this search">
              Check the order number or phone number, or look in “All orders”.
            </EmptyState>
          ) : (
            <EmptyState icon={ClipboardList} title={filter.key === 'active' ? 'All caught up' : 'No orders here yet'}>
              {filter.key === 'active' ? 'New orders appear here by themselves, with a sound.' : null}
            </EmptyState>
          )
        ) : (
          <>
            <div className="table-wrap orders-table">
              <table className="table table-click">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Items</th>
                    <th>Delivery</th>
                    <th>Payment</th>
                    <th className="num">Total</th>
                    <th>Status</th>
                    <th>
                      <span className="sr-only">Next step</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {orders.data.orders.map((o) => (
                    <OrderRow key={o.id} order={o} onNext={() => void next.run(o)} busy={next.change.isPending && next.change.variables?.id === o.id} />
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="order-cards">
              {orders.data.orders.map((o) => (
                <OrderCard key={o.id} order={o} onNext={() => void next.run(o)} busy={next.change.isPending && next.change.variables?.id === o.id} />
              ))}
            </ul>
            <Pager page={page} limit={LIMIT} total={orders.data.total} onPage={(p) => setListQuery({ s: filter.key, q: search, p })} />
          </>
        )}
      </Card>
      {next.dialog}
    </>
  );
}

function itemsSummary(o: OrderListItem) {
  return o.items.map((i) => `${i.productName} ${i.variantLabel} × ${i.quantity}`).join(', ');
}

const totalWeight = (o: OrderListItem) => o.items.reduce((s, i) => s + i.grossWeightG * i.quantity, 0);
const customerName = (o: OrderListItem) => o.user.name || o.addressSnapshot?.name || 'Customer';

function NextButton({ order: o, onNext, busy }: { order: OrderListItem; onNext: () => void; busy: boolean }) {
  const step = NEXT_STEP[o.status];
  if (!step) return null;
  return (
    <Button
      size="sm"
      kind={o.status === 'PLACED' ? 'primary' : 'secondary'}
      busy={busy}
      onClick={(e) => {
        e.stopPropagation();
        onNext();
      }}
    >
      {step.label}
    </Button>
  );
}

function OrderRow({ order: o, onNext, busy }: { order: OrderListItem; onNext: () => void; busy: boolean }) {
  const open = () => navigate('orders', o.id);
  return (
    <tr className={o.status === 'PLACED' ? 'is-new' : undefined} onClick={open}>
      <td>
        <a className="cell-title" href={href('orders', o.id)} onClick={(e) => e.stopPropagation()}>
          #{o.orderNumber}
        </a>
        <div className="cell-sub">{dateTime(o.createdAt)}</div>
      </td>
      <td>
        <div className="cell-strong">{customerName(o)}</div>
        <div className="cell-sub">+91 {phone(o.user.phone)}</div>
      </td>
      <td className="cell-items">
        <div className="cell-strong">
          {plural(o.items.reduce((s, i) => s + i.quantity, 0), 'pack')} · {weight(totalWeight(o))}
        </div>
        <div className="cell-sub clamp-1" title={itemsSummary(o)}>
          {itemsSummary(o)}
        </div>
      </td>
      <td>
        <div className="cell-strong nowrap">{deliveryWhen(o)}</div>
        {isLate(o) ? <Badge tone="danger">Late</Badge> : <div className="cell-sub">{o.deliveryType === 'EXPRESS' ? 'Express' : 'Slot'}</div>}
      </td>
      <td className="cell-sub nowrap">{paymentText(o.paymentMethod, o.paymentStatus)}</td>
      <td className="num cell-strong">{rupees(orderTotal(o))}</td>
      <td>
        <StatusBadge status={o.status} />
      </td>
      <td className="cell-action">
        <div className="row-actions">
          <NextButton order={o} onNext={onNext} busy={busy} />
          <ChevronRight className="row-chevron" aria-hidden size={18} />
        </div>
      </td>
    </tr>
  );
}

function OrderCard({ order: o, onNext, busy }: { order: OrderListItem; onNext: () => void; busy: boolean }) {
  return (
    <li className={`order-card ${o.status === 'PLACED' ? 'is-new' : ''}`}>
      <a className="order-card-main" href={href('orders', o.id)}>
        <div className="order-card-top">
          <strong className="order-card-no">#{o.orderNumber}</strong>
          <StatusBadge status={o.status} />
        </div>
        <div className="order-card-when">
          {deliveryWhen(o)} {isLate(o) ? <Badge tone="danger">Late</Badge> : null}
        </div>
        <div className="order-card-line">
          {customerName(o)} · +91 {phone(o.user.phone)}
        </div>
        <div className="order-card-line muted clamp-2">
          {plural(o.items.length, 'item')} ({weight(totalWeight(o))}): {itemsSummary(o)}
        </div>
        <div className="order-card-foot">
          <span className="muted">
            {paymentText(o.paymentMethod, o.paymentStatus)} · placed {dateTimeInline(o.createdAt)}
          </span>
          <strong>{rupees(orderTotal(o))}</strong>
        </div>
      </a>
      {NEXT_STEP[o.status] ? (
        <div className="order-card-actions">
          <NextButton order={o} onNext={onNext} busy={busy} />
        </div>
      ) : null}
    </li>
  );
}
