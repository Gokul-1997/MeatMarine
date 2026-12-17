/** Shapes returned by the API (backend/src/modules/admin/admin.routes.ts). Money is in paise, weights in grams. */

export type Role = 'CUSTOMER' | 'ADMIN' | 'STORE_MANAGER' | 'DELIVERY';
export type OrderStatus = 'PENDING_PAYMENT' | 'PLACED' | 'CONFIRMED' | 'PACKING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
export type PaymentMethod = 'RAZORPAY' | 'COD' | 'WALLET';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export type ProductKind = 'FISH' | 'SEAFOOD' | 'CHICKEN' | 'MUTTON' | 'EGG' | 'READY_TO_COOK' | 'DRY_FISH';
export type SourceType = 'SEA' | 'RIVER' | 'FARM' | 'COUNTRY' | 'NA';

export interface StaffUser {
  id: string;
  phone: string;
  name: string | null;
  role: Role;
}

export interface Store {
  id: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  deliveryRadiusKm: number;
  isActive: boolean;
}

export interface AddressSnapshot {
  label?: string;
  name?: string;
  phone?: string;
  line1?: string;
  line2?: string | null;
  landmark?: string | null;
  city?: string;
  pincode?: string;
  lat?: number;
  lng?: number;
}

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  variantLabel: string;
  cutOptionName: string | null;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  lineTotal: number;
  grossWeightG: number;
  netWeightG: number;
  actualWeightG: number | null;
  /** order details only */
  variant?: { product: { kind: ProductKind; slug: string } };
}

interface OrderBase {
  id: string;
  orderNumber: string;
  userId: string;
  storeId: string;
  status: OrderStatus;
  deliveryType: 'EXPRESS' | 'SCHEDULED';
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
  weightRefund: number;
  couponCode: string | null;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  instructions: string | null;
  cancelReason: string | null;
  deliveryPartnerId: string | null;
  deliveredAt: string | null;
  createdAt: string;
  addressSnapshot: AddressSnapshot;
  items: OrderItem[];
}

export interface OrderListItem extends OrderBase {
  user: { name: string | null; phone: string };
}

export interface OrderEvent {
  id: string;
  status: OrderStatus;
  note: string | null;
  createdAt: string;
}

export interface OrderDetail extends OrderBase {
  events: OrderEvent[];
  store: { id: string; name: string; phone: string; address: string };
  deliveryPartner: { id: string; name: string | null; phone: string } | null;
}

export interface Customer {
  id: string;
  phone: string;
  name: string | null;
  walletBalance: number;
  isBlocked: boolean;
  createdAt: string;
  _count: { orders: number };
}

export interface Dashboard {
  date: string;
  orders: number;
  revenue: number;
  byStatus: Partial<Record<OrderStatus, number>>;
  openByStatus?: Partial<Record<OrderStatus, number>>;
  lowStock: {
    storeId: string;
    variantId: string;
    productId?: string;
    product: string;
    slug?: string;
    kind?: ProductKind;
    imageUrl?: string | null;
    variant: string;
    quantity: number;
  }[];
  pendingStockAlerts: number;
  /** sales per day, oldest first, today last (missing on an older server) */
  trend?: { date: string; orders: number; revenue: number }[];
  topProducts?: { productId: string; name: string; localName: string | null; slug: string; kind: ProductKind; imageUrl: string | null; quantity: number; revenue: number }[];
}

export interface StockItem {
  variantId: string;
  productId?: string;
  slug?: string;
  kind?: ProductKind;
  imageUrl?: string | null;
  product: string;
  localName: string | null;
  category: string;
  variant: string;
  price: number;
  quantity: number;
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
  sortOrder: number;
  isActive: boolean;
  /** packs in stock at the chosen shop */
  stock?: number | null;
}

export interface CutOption {
  id: string;
  name: string;
  description: string | null;
  yieldPercent: number | null;
  extraPrice: number;
  isDefault: boolean;
  sortOrder: number;
  isActive: boolean;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  localName: string | null;
  imageUrl: string | null;
  emoji: string | null;
  color: string | null;
  sortOrder: number;
  isActive: boolean;
  _count?: { products: number };
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  localName: string | null;
  description: string;
  kind: ProductKind;
  source: SourceType;
  categoryId: string;
  imageUrls: string[];
  tags: string[];
  isActive: boolean;
  isBestseller: boolean;
  isTodaysCatch: boolean;
  catchNote: string | null;
  sortOrder: number;
  category: Category;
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
  sortOrder: number;
  isActive: boolean;
}

export interface Coupon {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'FLAT' | 'PERCENT';
  discountValue: number;
  maxDiscount: number | null;
  minOrderValue: number;
  validFrom: string;
  validTo: string | null;
  usageLimit: number | null;
  perUserLimit: number;
  firstOrderOnly: boolean;
  isActive: boolean;
  _count: { redemptions: number };
}

export interface DeliveryPartner {
  id: string;
  name: string | null;
  phone: string;
  storeId: string | null;
}

/** An uploaded photo (POST /admin/media). */
export interface Media {
  id: string;
  ext: string;
  width: number;
  height: number;
  size: number;
  /** stored on products, categories and banners */
  path: string;
  /** full address to show it */
  url: string;
}
