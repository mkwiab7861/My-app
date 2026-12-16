export type ProductFormat = 'HTML' | 'APK' | 'VIDEO' | 'PDF' | 'TOOL';

export function formatProductTypeLabel(format: ProductFormat | string): string {
  if (format === 'TOOL' || format === 'PDF') return 'Analysis PDF';
  return format;
}

export type CategoryFilter =
  | 'All Files'
  | 'APK Predictor'
  | 'Trick Videos'
  | 'Free Videos'
  | 'Paid Videos'
  | 'PDF Learning';

export type PaymentMethod = 'NayaPay' | 'USDT';

export type OrderStatus = 'Pending Verification' | 'Verified / Approved';

export type AppView =
  | 'catalog'
  | 'detail'
  | 'checkout'
  | 'orders'
  | 'profile'
  | 'admin';

export interface Product {
  id: string;
  brandPrefix: string;
  format: ProductFormat;
  fileSize: string;
  fileName: string;
  title: string;
  subtitle: string;
  description: string;
  isFree: boolean;
  pricePkr: number;
  originalPricePkr?: number;
  priceUsdt: number;
  discountBadge?: string; // e.g., "20% OFF" or "FREE"
  offerTag?: string; // e.g., "Launch Offer"
  deliveryNote: string; // e.g., "Direct Verified"
  noteBox?: string;
  bonusNote?: string;
  previewImage: string;
  thumbnails: string[];
  downloadUrl: string;
  createdAt: string;
}

export interface StoreSettings {
  storeName: string;
  avatarUrl: string;
  liveOfferEnabled: boolean;
  liveOfferText: string;
  supportPhone: string;
  supportTelegram: string;
  supportTelegramSupport: string;
  adminPasscode: string;
}

export interface PaymentSettings {
  nayapayTitle: string;
  nayapayNumber: string;
  nayapayQrUrl?: string;
  usdtAddress: string;
  usdtNetwork: string;
  usdtQrUrl?: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface OrderItem {
  productId: string;
  title: string;
  fileName: string;
  format: ProductFormat;
  fileSize: string;
  pricePkr: number;
  priceUsdt: number;
  quantity: number;
  downloadUrl: string;
}

export interface Order {
  id: string;
  userId: string;
  buyerName: string;
  buyerContact: string;
  paymentMethod: PaymentMethod;
  amountPaid: string;
  transactionId: string;
  totalPkr: number;
  totalUsdt: number;
  items: OrderItem[];
  status: OrderStatus;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  username?: string;
  name: string;
  contact: string;
  email?: string;
  authProvider: 'password' | 'google' | 'quick';
  signedInAt: string;
}

export interface StoreDataBackup {
  version: number;
  exportedAt: string;
  storeSettings: StoreSettings;
  paymentSettings: PaymentSettings;
  products: Product[];
  orders: Order[];
}
