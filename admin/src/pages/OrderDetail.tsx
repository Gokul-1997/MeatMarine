import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Check, MapPin, MessageCircle, Phone, Printer, Scale, StickyNote, TriangleAlert } from 'lucide-react';
import { api, errorText } from '../api';
import { Avatar, Badge, Button, Callout, Card, ErrorState, Field, LinkButton, Modal, PageHeader, PageLoading, StatusBadge } from '../components/ui';
import { ProductThumb } from '../components/Thumb';
import {
  CANCELLABLE,
  dateTime,
  dateTimeInline,
  deliveryWhen,
  isLate,
  NEXT_STEP,
  orderTotal,
  paymentText,
  phone,
  plural,
  rupees,
  STATUS,
  weight,
  WEIGHABLE,
} from '../format';
import { href } from '../router';
import { useShop } from '../shop';
import { toast } from '../toast';
import type { DeliveryPartner, OrderDetail, OrderItem, OrderStatus } from '../types';
import { lastListHash, useNextStep, useStatusChange } from './Orders';

interface DetailResponse {
  order: OrderDetail;
  customer: { id: string; name: string | null; phone: string; _count: { orders: number } } | null;
}

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'PLACED', label: 'Placed' },
  { status: 'CONFIRMED', label: 'Confirmed' },
  { status: 'PACKING', label: 'Packing' },
  { status: 'OUT_FOR_DELIVERY', label: 'Out for delivery' },
  { status: 'DELIVERED', label: 'Delivered' },
];

export function OrderDetailPage({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ['order', id],
    queryFn: () => api<DetailResponse>(`/admin/orders/${encodeURIComponent(id)}`),
    refetchInterval: 30_000,
  });
  const next = useNextStep();
  const change = useStatusChange();
  const [cancelling, setCancelling] = useState(false);
  const back = { href: lastListHash() ?? href('orders'), label: 'Orders' };

  if (q.isPending) return <PageLoading rows={4} />;
  if (q.error)
    return (
      <>
        <PageHeader back={back} title="Order" />
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </>
    );

  const { order: o, customer } = q.data;
  const step = NEXT_STEP[o.status];
  const a = o.addressSnapshot ?? {};
  const cashToCollect = o.paymentMethod === 'COD' && o.paymentStatus !== 'PAID' && o.status !== 'CANCELLED' ? o.payable : 0;
  const mapsUrl = a.lat && a.lng ? `https://www.google.com/maps/search/?api=1&query=${a.lat},${a.lng}` : null;
  const reached = (s: OrderStatus) => o.events.find((e) => e.status === s);
  const currentIndex = STEPS.findIndex((s) => s.status === o.status);

  return (
    <>
      <div className="no-print">
        <PageHeader
          back={back}
          title={`Order #${o.orderNumber}`}
          meta={
            <>
              <StatusBadge status={o.status} />
              {isLate(o) ? <Badge tone="danger">Late</Badge> : null}
            </>
          }
          description={
            <>
              Placed {dateTimeInline(o.createdAt)} · deliver <strong className="nowrap">{deliveryWhen(o).replace(/^Express/, 'express')}</strong>
            </>
          }
          actions={
            <>
              <Button icon={Printer} onClick={() => window.print()}>
                Print slip
              </Button>
              {CANCELLABLE.includes(o.status) ? (
                <Button kind="danger-ghost" icon={Ban} onClick={() => setCancelling(true)}>
                  Cancel order
                </Button>
              ) : null}
              {o.status === 'PLACED' ? (
                <Button disabled={change.isPending} onClick={() => change.mutate({ id: o.id, status: 'PACKING', done: 'Packing started' })}>
                  Start packing now
                </Button>
              ) : null}
              {step ? (
                <Button kind="primary" icon={Check} busy={next.change.isPending} onClick={() => void next.run(o)}>
                  {step.label}
                </Button>
              ) : null}
            </>
          }
        />

        {o.status === 'CANCELLED' ? (
          <Callout tone="danger" icon={Ban} title="This order was cancelled">
            {o.cancelReason ?? 'No reason was given.'}
          </Callout>
        ) : o.status === 'PENDING_PAYMENT' ? (
          <Callout tone="warning" icon={TriangleAlert} title="Waiting for the online payment">
            The customer has not finished paying. Do not pack this order yet.
          </Callout>
        ) : (
          <ol className="stepper" aria-label="Order progress">
            {STEPS.map((s, i) => {
              const done = i <= currentIndex;
              const at = reached(s.status)?.createdAt;
              return (
                <li key={s.status} className={`step ${done ? 'is-done' : ''} ${i === currentIndex ? 'is-current' : ''}`}>
                  <span className="step-dot" aria-hidden>
                    {done ? <Check size={14} strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="step-text">
                    <strong>{s.label}</strong>
                    <span>{at ? dateTime(at) : i === currentIndex + 1 ? 'Next' : ' '}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        {cashToCollect > 0 && o.status === 'OUT_FOR_DELIVERY' ? (
          <Callout tone="warning" icon={TriangleAlert} title={`Collect ${rupees(cashToCollect)} in cash`}>
            Cash on delivery: take the money when you hand over the order.
          </Callout>
        ) : null}

        <div className="detail-layout">
          <div className="stack">
            <Card title={`Items (${o.items.length})`} description={WEIGHABLE.includes(o.status) ? 'Weigh each item before packing. If it is lighter than ordered, the difference goes back to the customer by itself.' : undefined} flush>
              <ul className="items">
                {o.items.map((item) => (
                  <ItemRow key={item.id} orderId={o.id} item={item} canWeigh={WEIGHABLE.includes(o.status)} />
                ))}
              </ul>
            </Card>

            <Card title="Payment">
              <dl className="bill">
                <div>
                  <dt>Items (MRP {rupees(o.itemsMrpTotal)})</dt>
                  <dd>{rupees(o.itemsTotal)}</dd>
                </div>
                {o.couponDiscount > 0 ? (
                  <div>
                    <dt>
                      Coupon <code className="code-chip">{o.couponCode}</code>
                    </dt>
                    <dd className="is-minus">− {rupees(o.couponDiscount)}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Delivery</dt>
                  <dd>{o.deliveryFee ? rupees(o.deliveryFee) : 'Free'}</dd>
                </div>
                <div className="bill-total">
                  <dt>Order total</dt>
                  <dd>{rupees(orderTotal(o))}</dd>
                </div>
                {o.walletUsed > 0 ? (
                  <div>
                    <dt>Paid from wallet</dt>
                    <dd>{rupees(o.walletUsed)}</dd>
                  </div>
                ) : null}
                {o.weightRefund > 0 ? (
                  <div>
                    <dt>Weight refund{o.paymentMethod === 'COD' ? '' : ' (to wallet)'}</dt>
                    <dd className="is-minus">− {rupees(o.weightRefund)}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Payment</dt>
                  <dd>{paymentText(o.paymentMethod, o.paymentStatus)}</dd>
                </div>
                {cashToCollect > 0 ? (
                  <div className="bill-total bill-cash">
                    <dt>Cash to collect</dt>
                    <dd>{rupees(cashToCollect)}</dd>
                  </div>
                ) : null}
              </dl>
            </Card>
          </div>

          <div className="stack">
            <Card title="Customer">
              <div className="person">
                <Avatar name={customer?.name || a.name} phone={customer?.phone} size={40} />
                <div>
                  <strong>{customer?.name || a.name || 'Customer'}</strong>
                  <span className="muted">
                    {customer ? (customer._count.orders <= 1 ? 'First order' : `${plural(customer._count.orders, 'order')} so far`) : ''}
                  </span>
                </div>
              </div>
              {customer ? (
                <div className="button-row">
                  <LinkButton size="sm" icon={Phone} href={`tel:+91${customer.phone}`}>
                    +91 {phone(customer.phone)}
                  </LinkButton>
                  <LinkButton size="sm" icon={MessageCircle} href={`https://wa.me/91${customer.phone}`} target="_blank" rel="noreferrer">
                    WhatsApp
                  </LinkButton>
                </div>
              ) : null}
            </Card>

            <Card title="Deliver to">
              <address className="address">
                {a.name ? <strong>{a.name}</strong> : null}
                {a.phone && a.phone !== customer?.phone ? <a href={`tel:+91${a.phone}`}>+91 {phone(a.phone)}</a> : null}
                <span>{[a.line1, a.line2].filter(Boolean).join(', ')}</span>
                {a.landmark ? <span>Near {a.landmark}</span> : null}
                <span>{[a.city, a.pincode].filter(Boolean).join(' – ')}</span>
              </address>
              {o.instructions ? (
                <Callout tone="info" icon={StickyNote} title="Note from the customer">
                  {o.instructions}
                </Callout>
              ) : null}
              {mapsUrl ? (
                <LinkButton size="sm" icon={MapPin} href={mapsUrl} target="_blank" rel="noreferrer">
                  Open in Google Maps
                </LinkButton>
              ) : null}
              <DeliveryPartnerPicker order={o} />
            </Card>

            <Card title="History">
              <ol className="timeline">
                {o.events.map((e) => (
                  <li key={e.id} className={`timeline-${STATUS[e.status].tone}`}>
                    <span className="timeline-dot" aria-hidden />
                    <div>
                      <strong>{STATUS[e.status].label}</strong>
                      <span className="muted"> · {dateTime(e.createdAt)}</span>
                      {e.note ? <div className="muted small">{e.note}</div> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        </div>
      </div>

      <PrintSlip order={o} customerName={customer?.name || a.name || 'Customer'} customerPhone={customer?.phone ?? ''} />
      {cancelling ? <CancelDialog order={o} onClose={() => setCancelling(false)} /> : null}
      {next.dialog}
    </>
  );
}

function ItemRow({ orderId, item, canWeigh }: { orderId: string; item: OrderItem; canWeigh: boolean }) {
  const queryClient = useQueryClient();
  const [grams, setGrams] = useState('');
  const [confirmLow, setConfirmLow] = useState(false);
  const expected = item.grossWeightG * item.quantity;
  const save = useMutation({
    mutationFn: (actualWeightG: number) =>
      api<{ refund: number }>(`/admin/orders/${orderId}/items/${item.id}/weight`, { method: 'PATCH', body: { actualWeightG } }),
    onSuccess: (r) => {
      toast(r.refund > 0 ? `Weight saved. ${rupees(r.refund)} goes back to the customer for the missing weight.` : 'Weight saved');
      setConfirmLow(false);
      void queryClient.invalidateQueries({ queryKey: ['order', orderId] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });
  const value = Number(grams);
  const valid = /^\d+$/.test(grams) && value > 0 && value <= 100_000;
  const diff = item.actualWeightG !== null ? item.actualWeightG - expected : 0;

  return (
    <li className="item">
      <ProductThumb imageUrl={item.imageUrl} slug={item.variant?.product.slug} kind={item.variant?.product.kind} size={52} />
      <div className="item-main">
        <strong>{item.productName}</strong>
        <span className="item-meta">
          {item.variantLabel}
          {item.cutOptionName ? ` · ${item.cutOptionName}` : ''}
        </span>
        <span className="item-meta">
          {item.quantity} × {rupees(item.unitPrice)} · should weigh <strong>{weight(expected)}</strong>
        </span>
      </div>
      <div className="item-side">
        <span className="item-total">{rupees(item.lineTotal)}</span>
        {item.actualWeightG !== null ? (
          <Badge tone={diff < 0 ? 'warning' : 'success'} icon={Scale}>
            {weight(item.actualWeightG)}
            {diff < 0 ? ` (${weight(-diff)} less)` : ''}
          </Badge>
        ) : canWeigh ? (
          <form
            className="weigh"
            onSubmit={(e) => {
              e.preventDefault();
              if (!valid) return;
              if (expected - value > expected * 0.2) setConfirmLow(true);
              else save.mutate(value);
            }}
          >
            <div className="affix has-suffix weigh-input">
              <input className="input" inputMode="numeric" placeholder="Weight" aria-label={`Weight of ${item.productName} in grams`} value={grams} onChange={(e) => setGrams(e.target.value.replace(/\D/g, '').slice(0, 6))} />
              <span className="affix-text affix-suffix">g</span>
            </div>
            <Button size="sm" type="submit" disabled={!valid} busy={save.isPending}>
              Save
            </Button>
          </form>
        ) : null}
      </div>
      {confirmLow ? (
        <Modal
          title="Much lighter than ordered"
          size="sm"
          onClose={() => setConfirmLow(false)}
          busy={save.isPending}
          footer={
            <>
              <Button onClick={() => setConfirmLow(false)}>Check again</Button>
              <Button kind="primary" busy={save.isPending} onClick={() => save.mutate(value)}>
                Save {weight(value)}
              </Button>
            </>
          }
        >
          <p>
            {weight(value)} is much less than the {weight(expected)} ordered. The customer gets the difference back. A saved weight cannot be changed.
          </p>
        </Modal>
      ) : null}
    </li>
  );
}

function DeliveryPartnerPicker({ order }: { order: OrderDetail }) {
  const queryClient = useQueryClient();
  const partners = useQuery({
    queryKey: ['delivery-partners'],
    queryFn: () => api<{ partners: DeliveryPartner[] }>('/admin/delivery-partners').then((r) => r.partners),
    staleTime: 5 * 60_000,
  });
  const assign = useMutation({
    mutationFn: (deliveryPartnerId: string) => api(`/admin/orders/${order.id}/assign`, { body: { deliveryPartnerId } }),
    onSuccess: () => {
      toast('Delivery person set');
      void queryClient.invalidateQueries({ queryKey: ['order', order.id] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });
  if (!partners.data?.length || order.status === 'DELIVERED' || order.status === 'CANCELLED') {
    return order.deliveryPartner ? <p className="muted small">Delivered by {order.deliveryPartner.name || `+91 ${phone(order.deliveryPartner.phone)}`}</p> : null;
  }
  return (
    <Field label="Delivery person">
      {(fid) => (
        <select id={fid} className="input" value={order.deliveryPartnerId ?? ''} disabled={assign.isPending} onChange={(e) => e.target.value && assign.mutate(e.target.value)}>
          <option value="">Not chosen</option>
          {partners.data.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name || 'Delivery'} · +91 {phone(p.phone)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

const REASONS = ['Item not available today', 'Customer asked to cancel', 'Cannot deliver to this address', 'Customer not reachable'];

function CancelDialog({ order, onClose }: { order: OrderDetail; onClose: () => void }) {
  const change = useStatusChange();
  const [reason, setReason] = useState(REASONS[0]);
  const [other, setOther] = useState('');
  const [refundTo, setRefundTo] = useState<'SOURCE' | 'WALLET'>('SOURCE');
  const paidOnline = order.paymentMethod === 'RAZORPAY' && order.paymentStatus === 'PAID';
  const note = reason === 'other' ? other.trim() : reason;

  return (
    <Modal
      title={`Cancel order #${order.orderNumber}?`}
      description="The items go back into stock and the customer gets a message."
      onClose={onClose}
      busy={change.isPending}
      footer={
        <>
          <Button onClick={onClose} disabled={change.isPending}>
            Keep the order
          </Button>
          <Button
            kind="danger"
            busy={change.isPending}
            disabled={note.length < 3}
            onClick={() => change.mutate({ id: order.id, status: 'CANCELLED', note, refundTo, done: 'Order cancelled. The customer has been told.' }, { onSuccess: onClose })}
          >
            Cancel order
          </Button>
        </>
      }
    >
      <fieldset className="choices">
        <legend>Reason (the customer sees this)</legend>
        {REASONS.map((r) => (
          <label key={r} className="choice">
            <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} /> {r}
          </label>
        ))}
        <label className="choice">
          <input type="radio" name="reason" checked={reason === 'other'} onChange={() => setReason('other')} /> Other reason
        </label>
        {reason === 'other' ? <input className="input" maxLength={200} placeholder="Write the reason" value={other} onChange={(e) => setOther(e.target.value)} autoFocus /> : null}
      </fieldset>
      {paidOnline ? (
        <fieldset className="choices">
          <legend>Refund {rupees(order.payable - order.weightRefund)}</legend>
          <label className="choice">
            <input type="radio" name="refund" checked={refundTo === 'SOURCE'} onChange={() => setRefundTo('SOURCE')} /> To the customer’s bank / UPI (takes 5–7 days)
          </label>
          <label className="choice">
            <input type="radio" name="refund" checked={refundTo === 'WALLET'} onChange={() => setRefundTo('WALLET')} /> To their Meat &amp; Marine wallet (instant)
          </label>
        </fieldset>
      ) : null}
      {order.walletUsed > 0 ? <p className="muted small">{rupees(order.walletUsed)} paid from the wallet goes back to the wallet.</p> : null}
    </Modal>
  );
}

/** The packing slip printed with "Print slip" (only shown on paper). */
function PrintSlip({ order: o, customerName, customerPhone }: { order: OrderDetail; customerName: string; customerPhone: string }) {
  const shop = useShop();
  const a = o.addressSnapshot ?? {};
  const cash = o.paymentMethod === 'COD' && o.paymentStatus !== 'PAID' && o.status !== 'CANCELLED' ? o.payable : 0;
  return (
    <section className="print-slip" aria-hidden>
      <header className="slip-head">
        <div>
          <h1>{shop?.name ?? o.store.name}</h1>
          <p>{shop?.address ?? o.store.address}</p>
        </div>
        <div className="slip-no">
          <strong>#{o.orderNumber}</strong>
          <span>{dateTime(o.createdAt)}</span>
        </div>
      </header>
      <div className="slip-grid">
        <div>
          <h2>Deliver to</h2>
          <p>
            <strong>{a.name || customerName}</strong>
            <br />
            +91 {phone(a.phone || customerPhone)}
            <br />
            {[a.line1, a.line2].filter(Boolean).join(', ')}
            {a.landmark ? (
              <>
                <br />
                Near {a.landmark}
              </>
            ) : null}
            <br />
            {[a.city, a.pincode].filter(Boolean).join(' – ')}
          </p>
        </div>
        <div>
          <h2>Delivery</h2>
          <p>
            <strong>{deliveryWhen(o)}</strong>
            <br />
            {paymentText(o.paymentMethod, o.paymentStatus)}
          </p>
          {cash > 0 ? <p className="slip-cash">Collect {rupees(cash)} cash</p> : null}
        </div>
      </div>
      {o.instructions ? <p className="slip-note">Note: {o.instructions}</p> : null}
      <table className="slip-items">
        <thead>
          <tr>
            <th>Item</th>
            <th>Qty</th>
            <th>Weight</th>
            <th>Packed</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {o.items.map((i) => (
            <tr key={i.id}>
              <td>
                {i.productName} – {i.variantLabel}
                {i.cutOptionName ? <div className="slip-sub">{i.cutOptionName}</div> : null}
              </td>
              <td>{i.quantity}</td>
              <td>{weight(i.grossWeightG * i.quantity)}</td>
              <td>{i.actualWeightG ? weight(i.actualWeightG) : '______'}</td>
              <td className="num">{rupees(i.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {o.couponDiscount > 0 ? (
            <tr>
              <td colSpan={4}>Coupon {o.couponCode}</td>
              <td className="num">− {rupees(o.couponDiscount)}</td>
            </tr>
          ) : null}
          <tr>
            <td colSpan={4}>Delivery</td>
            <td className="num">{o.deliveryFee ? rupees(o.deliveryFee) : 'Free'}</td>
          </tr>
          <tr className="slip-total">
            <td colSpan={4}>Total</td>
            <td className="num">{rupees(orderTotal(o))}</td>
          </tr>
        </tfoot>
      </table>
      <p className="slip-foot">Thank you for ordering from {shop?.name ?? 'us'}!</p>
    </section>
  );
}
