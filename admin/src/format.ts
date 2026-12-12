import type { OrderListItem, OrderStatus, PaymentMethod, PaymentStatus } from './types';

/** Times are always shown in shop time, whatever the computer's own time zone. */
const TZ = 'Asia/Kolkata';

export function rupees(paise: number) {
  const r = paise / 100;
  return `₹${r.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(r) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** "549.5" → 54950 paise; null when it is not a usable amount. */
export function toPaise(text: string): number | null {
  const t = text.trim().replace(/[,₹\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** 54950 → "549.50" for an input box. */
export const paiseInput = (paise: number) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));

export function weight(g: number) {
  return g >= 1000 ? `${(g / 1000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg` : `${g} g`;
}

export function phone(p: string) {
  const d = p.replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : p;
}

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const clock = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
const dayMonth = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short' });
const dayMonthYear = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });

/** YYYY-MM-DD in shop time */
export const shopDate = (d: Date = new Date()) => dayKey.format(d);

function addDays(ymd: string, days: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "today" / "yesterday" / "tomorrow" / "14 Dec" for a YYYY-MM-DD shop date */
export function dayName(ymd: string) {
  const today = shopDate();
  if (ymd === today) return 'today';
  if (ymd === addDays(today, -1)) return 'yesterday';
  if (ymd === addDays(today, 1)) return 'tomorrow';
  const d = new Date(`${ymd}T12:00:00+05:30`);
  return ymd.slice(0, 4) === today.slice(0, 4) ? dayMonth.format(d) : dayMonthYear.format(d);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const time = (iso: string) => clock.format(new Date(iso)).replace(/\s?(am|pm)$/i, (m) => m.toLowerCase());

/** "Today, 10:42 am" */
export function dateTime(iso: string) {
  return `${cap(dayName(shopDate(new Date(iso))))}, ${time(iso)}`;
}

/** "07:30" → "7:30 am" */
function hhmm(t: string) {
  const [h, m] = t.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
}

/** When the customer expects the order: "Express · by 11:30 am" / "Tomorrow, 7 am – 9 am" */
export function deliveryWhen(o: Pick<OrderListItem, 'deliveryType' | 'slotDate' | 'slotStart' | 'slotEnd' | 'expectedBy'>) {
  if (o.deliveryType === 'EXPRESS' || !o.slotDate || !o.slotStart) {
    const day = dayName(shopDate(new Date(o.expectedBy)));
    return `Express · by ${day === 'today' ? '' : `${day}, `}${time(o.expectedBy)}`;
  }
  return `${cap(dayName(o.slotDate))}, ${hhmm(o.slotStart)}${o.slotEnd ? ` – ${hhmm(o.slotEnd)}` : ''}`;
}

export const STATUS: Record<OrderStatus, { label: string; tone: 'new' | 'info' | 'transit' | 'good' | 'bad' | 'muted' }> = {
  PENDING_PAYMENT: { label: 'Awaiting payment', tone: 'muted' },
  PLACED: { label: 'New', tone: 'new' },
  CONFIRMED: { label: 'Confirmed', tone: 'info' },
  PACKING: { label: 'Packing', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', tone: 'transit' },
  DELIVERED: { label: 'Delivered', tone: 'good' },
  CANCELLED: { label: 'Cancelled', tone: 'bad' },
};

/** The next step for an order, matching what the API allows (orders.service ADMIN_TRANSITIONS). */
export const NEXT_STEP: Partial<Record<OrderStatus, { to: OrderStatus; label: string; done: string }>> = {
  PLACED: { to: 'CONFIRMED', label: 'Confirm order', done: 'Order confirmed' },
  CONFIRMED: { to: 'PACKING', label: 'Start packing', done: 'Packing started' },
  PACKING: { to: 'OUT_FOR_DELIVERY', label: 'Send for delivery', done: 'Sent for delivery' },
  OUT_FOR_DELIVERY: { to: 'DELIVERED', label: 'Mark delivered', done: 'Marked delivered' },
};

const OPEN: OrderStatus[] = ['PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'];

/** Still not delivered after the time the customer was promised. */
export const isLate = (o: Pick<OrderListItem, 'status' | 'expectedBy'>) => OPEN.includes(o.status) && new Date(o.expectedBy).getTime() < Date.now();

/** What the order came to when it was placed: items after coupon, plus delivery (before any weight refund). */
export const orderTotal = (o: Pick<OrderListItem, 'itemsTotal' | 'couponDiscount' | 'deliveryFee'>) => o.itemsTotal - o.couponDiscount + o.deliveryFee;

export const CANCELLABLE: OrderStatus[] = ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'];
export const WEIGHABLE: OrderStatus[] = ['PLACED', 'CONFIRMED', 'PACKING'];

export const PAYMENT_METHOD: Record<PaymentMethod, string> = {
  COD: 'Cash on delivery',
  RAZORPAY: 'Paid online',
  WALLET: 'Wallet',
};

export function paymentText(method: PaymentMethod, status: PaymentStatus) {
  if (method === 'COD') return status === 'PAID' ? 'Cash collected' : status === 'FAILED' ? 'Cash · not collected' : 'Cash on delivery';
  if (status === 'REFUNDED') return 'Refunded';
  if (status === 'FAILED') return 'Payment failed';
  if (status === 'PENDING') return 'Online · not paid yet';
  return method === 'WALLET' ? 'Paid from wallet' : 'Paid online';
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
