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

/** The same inside a sentence: "today, 10:42 am", "14 Dec, 1:51 pm". */
export const dateTimeInline = (iso: string) => dateTime(iso).replace(/^(Today|Yesterday|Tomorrow)\b/, (m) => m.toLowerCase());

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

export const STATUS: Record<OrderStatus, { label: string; tone: 'neutral' | 'brand' | 'info' | 'warning' | 'violet' | 'success' | 'danger' }> = {
  PENDING_PAYMENT: { label: 'Awaiting payment', tone: 'neutral' },
  PLACED: { label: 'New', tone: 'brand' },
  CONFIRMED: { label: 'Confirmed', tone: 'info' },
  PACKING: { label: 'Packing', tone: 'warning' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', tone: 'violet' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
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

const longDay = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const hourNow = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });

/** "Tuesday, 16 December" (shop time) */
export const longDate = (d: Date = new Date()) => longDay.format(d);

/** "Tue, 16 Dec" for a YYYY-MM-DD shop date */
export const shortDate = (ymd: string) => shortDay.format(new Date(`${ymd}T12:00:00+05:30`));

/** Good morning / afternoon / evening, by the shop's clock. */
export function greeting(d: Date = new Date()) {
  const h = Number(hourNow.format(d));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** ₹1.2L, ₹12.4k, ₹950 – for chart axes. */
export function rupeesShort(paise: number) {
  const r = paise / 100;
  if (r >= 100_000) return `₹${(r / 100_000).toLocaleString('en-IN', { maximumFractionDigits: 1 })}L`;
  if (r >= 1000) return `₹${(r / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 })}k`;
  return `₹${Math.round(r)}`;
}

/** Whole rupees, for big numbers on the dashboard. */
export const rupeesRound = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

/** Percent off between MRP and price (0 when none). */
export const percentOff = (mrp: number, price: number) => (mrp > price && mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0);

/** Two letters for an avatar: "Ravi Kumar" → "RK", no name → last two digits of the phone. */
export function initials(name: string | null | undefined, phoneNumber?: string) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (phoneNumber ?? '').slice(-2) || '•';
}

export const KIND_LABEL: Record<string, string> = {
  FISH: 'Fish',
  SEAFOOD: 'Prawns, crabs & seafood',
  CHICKEN: 'Chicken',
  MUTTON: 'Mutton',
  EGG: 'Eggs',
  READY_TO_COOK: 'Ready to cook',
  DRY_FISH: 'Dry fish',
};

export const SOURCE_LABEL: Record<string, string> = {
  SEA: 'Sea catch',
  RIVER: 'River / lake',
  FARM: 'Farm raised',
  COUNTRY: 'Country (naatu)',
  NA: 'Not shown',
};

/** <input type="color"> needs #rrggbb */
export function toHex(c: string) {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (/^#[0-9a-f]{3}$/i.test(c)) return `#${[...c.slice(1)].map((x) => x + x).join('')}`;
  return '#000000';
}
