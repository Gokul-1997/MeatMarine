// Shapes returned by the Meat Marine API (amounts in paise, weights in grams)

export type ProductKind = 'FISH' | 'SEAFOOD' | 'CHICKEN' | 'MUTTON' | 'EGG' | 'READY_TO_COOK' | 'DRY_FISH';
export type SourceType = 'SEA' | 'RIVER' | 'FARM' | 'COUNTRY' | 'NA';
export type DeliveryType = 'EXPRESS' | 'SCHEDULED';
export type PaymentMethod = 'RAZORPAY' | 'COD' | 'WALLET';
export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PLACED'
  | 'CONFIRMED'
  | 'PACKING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface User {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  role: string;
  referralCode: string;
  walletBalance: number;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  localName: string | null;
  imageUrl: string | null;
  emoji: string | null;
  color: string | null;
}

export interface Variant {
  id: string;
  label: string;
  grossWeightG: number;
  netWeightG: number;
  pieces: string | null;
  serves: number | null;
  mrp: number;
  price: number;
  pricePerKg: number;
  inStock: boolean;
  lowStock: boolean;
}

export interface CutOption {
  id: string;
  name: string;
  description: string | null;
  yieldPercent: number | null;
  extraPrice: number;
  isDefault: boolean;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  localName: string | null;
  description: string;
  kind: ProductKind;
  source: SourceType;
  category: { slug: string; name: string };
  imageUrl: string | null;
  imageUrls: string[];
  tags: string[];
  isBestseller: boolean;
  isTodaysCatch: boolean;
  catchNote: string | null;
  ratingAvg: number;
  ratingCount: number;
  discountPercent: number;
  inStock: boolean;
  variants: Variant[];
  cutOptions: CutOption[];
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  bgColor: string;
  textColor: string;
  deeplink: string | null;
}

export interface CouponSummary {
  code: string;
  title: string;
  description: string;
  minOrderValue: number;
  firstOrderOnly: boolean;
  discountType?: 'FLAT' | 'PERCENT';
  discountValue?: number;
  maxDiscount?: number | null;
  validTo?: string | null;
}

export interface HomeData {
  banners: Banner[];
  categories: Category[];
  todaysCatch: Product[];
  bestsellers: Product[];
  orderAgain: Product[];
  coupons: CouponSummary[];
}

export interface Slot {
  date: string;
  startTime: string;
  endTime: string;
  label: string;
  available: boolean;
  remaining: number;
}

export interface SlotDay {
  date: string;
  label: string;
  slots: Slot[];
}

export interface ExpressInfo {
  available: boolean;
  etaMinutes: number;
  label: string;
  expectedBy: string;
}

export interface DeliveryOptions {
  express: ExpressInfo;
  days: SlotDay[];
  nextSlot: Slot | null;
}

export interface StoreInfo {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  openTime: string;
  closeTime: string;
}

export type Serviceability =
  | {
      serviceable: false;
      message: string;
      /** the store whose products can still be browsed (missing on older servers) */
      nearestStore?: StoreInfo | null;
      distanceKm?: number | null;
    }
  | {
      serviceable: true;
      distanceKm: number;
      store: StoreInfo;
      express: ExpressInfo;
      nextSlot: Slot | null;
    };

export interface Address {
  id: string;
  label: 'HOME' | 'WORK' | 'OTHER';
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

export type LineIssue = 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK';

export interface QuoteLine {
  key: string;
  variantId: string;
  cutOptionId: string | null;
  productId: string | null;
  productSlug: string | null;
  productName: string;
  localName: string | null;
  imageUrl: string | null;
  kind: ProductKind | null;
  variantLabel: string;
  cutOptionName: string | null;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  lineTotal: number;
  lineMrp: number;
  grossWeightG: number;
  netWeightG: number;
  available: number;
  issue: LineIssue | null;
}

export interface Quote {
  storeId: string;
  lines: QuoteLine[];
  summary: {
    itemsMrpTotal: number;
    itemsTotal: number;
    productSavings: number;
    couponDiscount: number;
    baseDeliveryFee: number;
    expressFee: number;
    deliveryFee: number;
    walletBalance: number;
    walletUsed: number;
    payable: number;
    totalSavings: number;
  };
  coupon: { code: string; title: string; valid: boolean; discount: number; message: string; autoApplied: boolean } | null;
  bestCoupon: { code: string; title: string; discount: number } | null;
  freeDelivery: { threshold: number; remaining: number };
  fees: { delivery: number; express: number };
  minOrder: { value: number; met: boolean };
  canCheckout: boolean;
  issues: string[];
}

export interface OrderItem {
  id: string;
  productId: string;
  variantId: string;
  productName: string;
  variantLabel: string;
  cutOptionId: string | null;
  cutOptionName: string | null;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  lineTotal: number;
  grossWeightG: number;
  netWeightG: number;
  actualWeightG: number | null;
  variant?: { product: { kind: ProductKind; slug: string } };
}

export interface TimelineStep {
  status: OrderStatus;
  title: string;
  at: string | null;
  done: boolean;
  current: boolean;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  statusLabel: string;
  deliveryType: DeliveryType;
  slotDate: string | null;
  slotStart: string | null;
  slotEnd: string | null;
  expectedBy: string;
  itemsMrpTotal: number;
  itemsTotal: number;
  couponDiscount: number;
  deliveryFee: number;
  walletUsed: number;
  payable: number;
  couponCode: string | null;
  paymentMethod: PaymentMethod;
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
  instructions: string | null;
  cancelReason: string | null;
  weightRefund: number;
  deliveredAt: string | null;
  createdAt: string;
  addressSnapshot: Omit<Address, 'id' | 'isDefault'>;
  items: OrderItem[];
  store: { id: string; name: string; phone: string; address: string };
  review: { rating: number; comment: string | null } | null;
  deliveryPartner: { id: string; name: string | null; phone: string } | null;
  timeline: TimelineStep[];
  canCancel: boolean;
  canReview: boolean;
  canRetryPayment: boolean;
}

export interface OrderListItem {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  statusLabel: string;
  createdAt: string;
  expectedBy: string;
  deliveredAt: string | null;
  payable: number;
  total: number;
  itemCount: number;
  itemsPreview: string;
  imageUrl: string | null;
  thumbs?: { slug: string; kind: ProductKind; imageUrl: string | null }[];
  rating: number | null;
}

export interface PaymentPayload {
  provider: 'razorpay';
  mock: boolean;
  keyId: string;
  gatewayOrderId: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { contact: string; name: string; email: string };
}

export interface WalletTxn {
  id: string;
  type: 'CREDIT' | 'DEBIT';
  amount: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  data: Record<string, string> | null;
  readAt: string | null;
  createdAt: string;
}
