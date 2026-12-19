export type ProductFormat = 'HTML' | 'APK' | 'VIDEO' | 'PDF' | 'TOOL';

export function formatProductTypeLabel(format: ProductFormat | string): string {
  if (format === 'TOOL' || format === 'PDF') return 'Analysis PDF';
  return format;
}

export type CategoryFilter =
  | 'All Files'
  | 'APK Predictor'
  | 'Trick Videos'
  | 'PDF Learning';

export type PaymentMethod = 'NayaPay' | 'PhonePe' | 'USDT';

export const DEFAULT_PKR_PER_INR = 3.25;
export const DEFAULT_PKR_PER_USDT = 278;

export function convertPkrToInr(
  pkrAmount: number,
  pkrPerInrRate?: number
): number {
  const amount = Number(pkrAmount) || 0;
  if (amount <= 0) return 0;
  const rate =
    typeof pkrPerInrRate === 'number' && pkrPerInrRate > 0
      ? pkrPerInrRate
      : DEFAULT_PKR_PER_INR;
  return Math.max(1, Math.round(amount / rate));
}

export function convertPkrToUsdt(
  pkrAmount: number,
  pkrPerUsdtRate?: number
): number {
  const amount = Number(pkrAmount) || 0;
  if (amount <= 0) return 0;
  const rate =
    typeof pkrPerUsdtRate === 'number' && pkrPerUsdtRate > 0
      ? pkrPerUsdtRate
      : DEFAULT_PKR_PER_USDT;
  const raw = amount / rate;
  if (raw < 0.5) {
    return Math.max(0.01, Math.round(raw * 100) / 100);
  }
  return Math.round(raw * 10) / 10;
}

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
  phonepeTitle?: string;
  phonepeUpiId?: string;
  phonepeQrUrl?: string;
  pkrPerInrRate?: number;
  pkrPerUsdtRate?: number;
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
  buyerEmail?: string;
  buyerUsername?: string;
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

export interface ProductStats {
  productId: string;
  views: number;
  uniqueVisitors: number;
  clicks: number;
  buyClicks: number;
  updatedAt?: string;
}

export type SupportTicketStatus = 'open' | 'replied' | 'closed';

export type SupportSender = 'customer' | 'admin';

export interface SupportTicket {
  id: string;
  userId: string;
  customerName: string;
  customerContact?: string;
  customerEmail?: string;
  customerUsername?: string;
  orderId?: string;
  subject: string;
  status: SupportTicketStatus;
  lastMessagePreview: string;
  lastSender: SupportSender;
  unreadByAdmin: boolean;
  unreadByCustomer: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  sender: SupportSender;
  senderName: string;
  text: string;
  createdAt: string;
}
