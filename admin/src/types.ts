/** Shapes returned by the API (backend/src/modules/admin/admin.routes.ts). Money is in paise, weights in grams. */

export type Role = 'CUSTOMER' | 'ADMIN' | 'STORE_MANAGER' | 'DELIVERY';
export type OrderStatus = 'PENDING_PAYMENT' | 'PLACED' | 'CONFIRMED' | 'PACKING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
export type PaymentMethod = 'RAZORPAY' | 'COD' | 'WALLET';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';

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
  productName: string;
  variantLabel: string;
  cutOptionName: string | null;
  quantity: number;
  unitPrice: number;
  unitMrp: number;
  lineTotal: number;
  grossWeightG: number;
  netWeightG: number;
  actualWeightG: number | null;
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
  lowStock: { storeId: string; variantId: string; product: string; variant: string; quantity: number }[];
  pendingStockAlerts: number;
}

export interface StockItem {
  variantId: string;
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
  isActive: boolean;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  localName: string | null;
  kind: string;
  isActive: boolean;
  isBestseller: boolean;
  isTodaysCatch: boolean;
  catchNote: string | null;
  sortOrder: number;
  category: { id: string; name: string; sortOrder: number };
  variants: Variant[];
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
