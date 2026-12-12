import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../api';
import { Badge, Button, Card, ErrorState, Field, Loading, Modal, StatusBadge } from '../components/ui';
import {
  CANCELLABLE,
  dateTime,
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
import { toast } from '../toast';
import type { DeliveryPartner, OrderDetail, OrderItem } from '../types';
import { confirmStep, lastListHash, useStatusChange } from './Orders';

interface DetailResponse {
  order: OrderDetail;
  customer: { id: string; name: string | null; phone: string; _count: { orders: number } } | null;
}

export function OrderDetailPage({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ['order', id],
    queryFn: () => api<DetailResponse>(`/admin/orders/${encodeURIComponent(id)}`),
    refetchInterval: 30_000,
  });
  const change = useStatusChange();
  const [cancelling, setCancelling] = useState(false);

  const back = (
    <a className="back" href={lastListHash() ?? href('orders')}>
      ← All orders
    </a>
  );
  if (q.isPending) return <>{back}<Loading /></>;
  if (q.error) return <>{back}<ErrorState error={q.error} onRetry={() => void q.refetch()} /></>;

  const { order: o, customer } = q.data;
  const step = NEXT_STEP[o.status];
  const a = o.addressSnapshot ?? {};
  const total = orderTotal(o);
  const cashToCollect = o.paymentMethod === 'COD' && o.paymentStatus !== 'PAID' && o.status !== 'CANCELLED' ? o.payable : 0;
  const mapsUrl = a.lat && a.lng ? `https://www.google.com/maps/search/?api=1&query=${a.lat},${a.lng}` : null;

  return (
    <>
      {back}
      <div className="detail-head">
        <div>
          <h1>
            Order #{o.orderNumber} <StatusBadge status={o.status} />
            {isLate(o) ? <Badge tone="bad">Late</Badge> : null}
          </h1>
          <p className="muted">
            Placed {dateTime(o.createdAt).toLowerCase()} · deliver <strong className="nowrap">{deliveryWhen(o).replace(/^Express/, 'express')}</strong>
          </p>
        </div>
        <div className="detail-actions">
          {step ? (
            <Button
              kind="primary"
              busy={change.isPending}
              onClick={() => confirmStep(o, step.to) && change.mutate({ id: o.id, status: step.to, done: step.done })}
            >
              {step.label}
            </Button>
          ) : null}
          {o.status === 'PLACED' ? (
            <Button disabled={change.isPending} onClick={() => change.mutate({ id: o.id, status: 'PACKING', done: 'Packing started' })}>
              Start packing now
            </Button>
          ) : null}
          {CANCELLABLE.includes(o.status) ? (
            <Button kind="ghost" className="text-danger" onClick={() => setCancelling(true)}>
              Cancel order
            </Button>
          ) : null}
        </div>
      </div>

      {o.status === 'CANCELLED' && o.cancelReason ? (
        <p className="notice notice-bad">
          <strong>Cancelled:</strong> {o.cancelReason}
        </p>
      ) : null}
      {cashToCollect > 0 && o.status === 'OUT_FOR_DELIVERY' ? (
        <p className="notice notice-warn">
          <strong>Collect {rupees(cashToCollect)} in cash</strong> when you hand over this order.
        </p>
      ) : null}

      <div className="detail-grid">
        <div className="stack">
          <Card title={`Items (${o.items.length})`}>
            {WEIGHABLE.includes(o.status) ? (
              <p className="muted small">
                Weigh each item before packing and enter the weight in grams. If it is lighter than ordered, the customer
                gets the difference back by themselves (a small difference is allowed). A saved weight cannot be changed.
              </p>
            ) : null}
            <ul className="items">
              {o.items.map((item) => (
                <ItemRow key={item.id} orderId={o.id} item={item} canWeigh={WEIGHABLE.includes(o.status)} />
              ))}
            </ul>
          </Card>

          <Card title="Bill">
            <dl className="bill">
              <dt>Items</dt>
              <dd>
                {o.itemsMrpTotal > o.itemsTotal ? <s className="muted">{rupees(o.itemsMrpTotal)}</s> : null} {rupees(o.itemsTotal)}
              </dd>
              {o.couponDiscount > 0 ? (
                <>
                  <dt>Coupon {o.couponCode}</dt>
                  <dd>− {rupees(o.couponDiscount)}</dd>
                </>
              ) : null}
              <dt>Delivery</dt>
              <dd>{o.deliveryFee ? rupees(o.deliveryFee) : 'Free'}</dd>
              <dt className="bill-total">Order total</dt>
              <dd className="bill-total">{rupees(total)}</dd>
              {o.walletUsed > 0 ? (
                <>
                  <dt>Paid from wallet</dt>
                  <dd>{rupees(o.walletUsed)}</dd>
                </>
              ) : null}
              {o.weightRefund > 0 ? (
                <>
                  <dt>Weight refund{o.paymentMethod === 'COD' ? '' : ' (to wallet)'}</dt>
                  <dd>− {rupees(o.weightRefund)}</dd>
                </>
              ) : null}
              <dt>Payment</dt>
              <dd>{paymentText(o.paymentMethod, o.paymentStatus)}</dd>
              {cashToCollect > 0 ? (
                <>
                  <dt className="bill-total">Cash to collect</dt>
                  <dd className="bill-total">{rupees(cashToCollect)}</dd>
                </>
              ) : null}
            </dl>
          </Card>
        </div>

        <div className="stack">
          <Card title="Customer">
            <p>
              <strong>{customer?.name || a.name || 'Customer'}</strong>
              {customer ? <span className="muted"> · {customer._count.orders === 1 ? 'first order' : plural(customer._count.orders, 'order')}</span> : null}
            </p>
            {customer ? (
              <p className="contact">
                <a className="btn btn-secondary btn-small" href={`tel:+91${customer.phone}`}>
                  📞 +91 {phone(customer.phone)}
                </a>
                <a className="btn btn-secondary btn-small" href={`https://wa.me/91${customer.phone}`} target="_blank" rel="noreferrer">
                  WhatsApp
                </a>
              </p>
            ) : null}
          </Card>

          <Card title="Deliver to">
            <address className="address">
              {a.name ? <strong>{a.name}</strong> : null}
              {a.phone && a.phone !== customer?.phone ? (
                <a href={`tel:+91${a.phone}`}>+91 {phone(a.phone)}</a>
              ) : null}
              <span>{[a.line1, a.line2].filter(Boolean).join(', ')}</span>
              {a.landmark ? <span>Near {a.landmark}</span> : null}
              <span>{[a.city, a.pincode].filter(Boolean).join(' – ')}</span>
            </address>
            {o.instructions ? (
              <p className="notice notice-info">
                <strong>Note from customer:</strong> {o.instructions}
              </p>
            ) : null}
            {mapsUrl ? (
              <a className="btn btn-secondary btn-small" href={mapsUrl} target="_blank" rel="noreferrer">
                📍 Open in Google Maps
              </a>
            ) : null}
            <DeliveryPartnerPicker order={o} />
          </Card>

          <Card title="History">
            <ol className="timeline">
              {o.events.map((e) => (
                <li key={e.id}>
                  <span className={`dot dot-${STATUS[e.status].tone}`} aria-hidden />
                  <div>
                    <strong>{STATUS[e.status].label}</strong> <span className="muted">· {dateTime(e.createdAt).toLowerCase()}</span>
                    {e.note ? <div className="muted small">{e.note}</div> : null}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {cancelling ? <CancelDialog order={o} onClose={() => setCancelling(false)} /> : null}
    </>
  );
}

function ItemRow({ orderId, item, canWeigh }: { orderId: string; item: OrderItem; canWeigh: boolean }) {
  const queryClient = useQueryClient();
  const [grams, setGrams] = useState('');
  const expected = item.grossWeightG * item.quantity;
  const save = useMutation({
    mutationFn: (actualWeightG: number) =>
      api<{ refund: number }>(`/admin/orders/${orderId}/items/${item.id}/weight`, { method: 'PATCH', body: { actualWeightG } }),
    onSuccess: (r) => {
      toast(r.refund > 0 ? `Weight saved. ${rupees(r.refund)} goes back to the customer for the missing weight.` : 'Weight saved');
      void queryClient.invalidateQueries({ queryKey: ['order', orderId] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });
  const value = Number(grams);
  const valid = /^\d+$/.test(grams) && value > 0 && value <= 100_000;
  const diff = item.actualWeightG !== null ? item.actualWeightG - expected : 0;

  return (
    <li className="item">
      <div className="item-main">
        <strong>
          {item.productName} · {item.variantLabel}
        </strong>
        <span className="muted small">
          {item.quantity} × {rupees(item.unitPrice)}
          {item.cutOptionName ? ` · ${item.cutOptionName}` : ''} · should weigh {weight(expected)}
        </span>
      </div>
      <div className="item-side">
        <span className="item-total">{rupees(item.lineTotal)}</span>
        {item.actualWeightG !== null ? (
          <Badge tone={diff < 0 ? 'warn' : 'good'}>
            Weighed {weight(item.actualWeightG)}
            {diff < 0 ? ` (${weight(-diff)} less)` : ''}
          </Badge>
        ) : canWeigh ? (
          <form
            className="weigh"
            onSubmit={(e) => {
              e.preventDefault();
              if (!valid) return;
              const short = expected - value;
              if (short > expected * 0.2 && !window.confirm(`${weight(value)} is much less than ${weight(expected)}. Save it anyway?`)) return;
              save.mutate(value);
            }}
          >
            <input
              inputMode="numeric"
              placeholder="grams"
              aria-label={`Weight of ${item.productName} in grams`}
              value={grams}
              onChange={(e) => setGrams(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            <Button small type="submit" disabled={!valid} busy={save.isPending}>
              Save
            </Button>
          </form>
        ) : null}
      </div>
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
    return order.deliveryPartner ? (
      <p className="muted small">Delivered by {order.deliveryPartner.name || `+91 ${phone(order.deliveryPartner.phone)}`}</p>
    ) : null;
  }
  return (
    <div className="partner">
      <Field label="Delivery person">
        {(fid) => (
          <select
            id={fid}
            value={order.deliveryPartnerId ?? ''}
            disabled={assign.isPending}
            onChange={(e) => e.target.value && assign.mutate(e.target.value)}
          >
            <option value="">Not chosen</option>
            {partners.data.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name || 'Delivery'} · +91 {phone(p.phone)}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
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
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Keep the order</Button>
          <Button
            kind="danger"
            busy={change.isPending}
            disabled={note.length < 3}
            onClick={() =>
              change.mutate(
                { id: order.id, status: 'CANCELLED', note, refundTo, done: 'Order cancelled. The customer has been told.' },
                { onSuccess: onClose },
              )
            }
          >
            Cancel order
          </Button>
        </>
      }
    >
      <p className="muted">The items go back into stock and the customer gets a message.</p>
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
        {reason === 'other' ? (
          <input className="input" maxLength={200} placeholder="Write the reason" value={other} onChange={(e) => setOther(e.target.value)} autoFocus />
        ) : null}
      </fieldset>
      {paidOnline ? (
        <fieldset className="choices">
          <legend>Refund {rupees(order.payable - order.weightRefund)}</legend>
          <label className="choice">
            <input type="radio" name="refund" checked={refundTo === 'SOURCE'} onChange={() => setRefundTo('SOURCE')} /> To the customer's
            bank / UPI (takes 5–7 days)
          </label>
          <label className="choice">
            <input type="radio" name="refund" checked={refundTo === 'WALLET'} onChange={() => setRefundTo('WALLET')} /> To their Meat Marine
            wallet (instant)
          </label>
        </fieldset>
      ) : null}
      {order.walletUsed > 0 ? <p className="muted small">{rupees(order.walletUsed)} paid from the wallet goes back to the wallet.</p> : null}
    </Modal>
  );
}
