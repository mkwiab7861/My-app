export type ProductFormat = 'HTML' | 'APK' | 'VIDEO' | 'PDF' | 'TOOL';

export function formatProductTypeLabel(format: ProductFormat | string): string {
  if (format === 'TOOL' || format === 'PDF') return 'Analysis PDF';
  return format;
}

export type CategoryFilter =
  | 'All Files'
  | 'New Predictor'
  | 'HTML Hack'
  | 'Trick Videos'
  | 'Demo Test';

export type PaymentMethod = 'NayaPay' | 'PhonePe' | 'USDT' | 'Wallet';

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

export function convertInrToPkr(
  inrAmount: number,
  pkrPerInrRate?: number
): number {
  const amount = Number(inrAmount) || 0;
  if (amount <= 0) return 0;
  const rate =
    typeof pkrPerInrRate === 'number' && pkrPerInrRate > 0
      ? pkrPerInrRate
      : DEFAULT_PKR_PER_INR;
  return Math.max(1, Math.round(amount * rate));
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

export interface ProductAgeInfo {
  daysOld: number;
  badgeLabel: string;
  detailLabel: string;
  dateLabel: string;
  isToday: boolean;
  isFresh: boolean;
}

export function getProductAgeInfo(createdAt?: string): ProductAgeInfo | null {
  if (!createdAt) return null;
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return null;

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemStart = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  ).getTime();
  const daysOld = Math.max(0, Math.floor((todayStart - itemStart) / 86400000));

  const dateLabel = parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  if (daysOld === 0) {
    return {
      daysOld: 0,
      badgeLabel: 'Aaj ka · Today',
      detailLabel: `Today (New) · Listed ${dateLabel}`,
      dateLabel,
      isToday: true,
      isFresh: true,
    };
  }
  if (daysOld === 1) {
    return {
      daysOld: 1,
      badgeLabel: '1 day old',
      detailLabel: `1 day old (Yesterday) · Listed ${dateLabel}`,
      dateLabel,
      isToday: false,
      isFresh: true,
    };
  }
  if (daysOld < 30) {
    return {
      daysOld,
      badgeLabel: `${daysOld} days old`,
      detailLabel: `${daysOld} days old · Listed ${dateLabel}`,
      dateLabel,
      isToday: false,
      isFresh: daysOld <= 3,
    };
  }
  const months = Math.floor(daysOld / 30);
  const monthText = months === 1 ? '1 month' : `${months} months`;
  return {
    daysOld,
    badgeLabel: `${daysOld}d old`,
    detailLabel: `${daysOld} days old (${monthText}) · Listed ${dateLabel}`,
    dateLabel,
    isToday: false,
    isFresh: false,
  };
}

export type OrderStatus = 'Pending Verification' | 'Verified / Approved';

export type AppView =
  | 'catalog'
  | 'detail'
  | 'checkout'
  | 'orders'
  | 'wallet'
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
  demoVideoUrl?: string;
  demoPredictorUrl?: string;
  depositGateEnabled?: boolean;
  requiredDepositAmount?: number;
  depositInviteUrl?: string;
  depositInviteCode?: string;
  createdAt: string;
}

export interface StoreSettings {
  storeName: string;
  avatarUrl: string;
  liveOfferEnabled: boolean;
  liveOfferText: string;
  liveOfferEndsAt?: string;
  bundleEnabled?: boolean;
  bundleMinItems?: number;
  bundleDiscountPercent?: number;
  activityTickerEnabled?: boolean;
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
  paymentScreenshotUrl?: string;
  totalPkr: number;
  totalUsdt: number;
  couponCode?: string;
  discountInr?: number;
  items: OrderItem[];
  status: OrderStatus;
  referredByCode?: string;
  referredByUserId?: string;
  referralCommissionInr?: number;
  referralCredited?: boolean;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  username?: string;
  name: string;
  contact: string;
  email?: string;
  authProvider: 'password' | 'google' | 'quick';
  referredByCode?: string;
  referredByUserId?: string;
  referredByName?: string;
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

export interface ReferralSettings {
  enabled: boolean;
  commissionPercent: number;
  minDepositInr: number;
  minWithdrawInr: number;
  rewardEnabled?: boolean;
  rewardRequiredInvites?: number;
  rewardRequiredBuyers?: number;
  publicSiteUrl?: string;
  note?: string;
  updatedAt?: string;
}

export interface ReferralCodeEntry {
  code: string;
  referrerUserId: string;
  referrerName: string;
  createdAt?: string;
}

export interface ReferralRecord {
  referredUserId: string;
  referredUsername?: string;
  referredName: string;
  referralCode: string;
  referrerUserId: string;
  ordersCount: number;
  totalOrderInr: number;
  totalCommissionInr: number;
  lastProductId?: string;
  lastProductTitle?: string;
  joinedAt: string;
  updatedAt?: string;
}

export interface WalletSummary {
  userId: string;
  balanceInr: number;
  totalDepositedInr: number;
  totalWithdrawnInr: number;
  totalReferralEarnedInr: number;
  referralCount: number;
  updatedAt?: string;
}

export type WalletTxType =
  | 'deposit'
  | 'withdraw'
  | 'referral_commission'
  | 'admin_adjustment';

export type WalletTxStatus = 'Pending' | 'Approved' | 'Rejected';

export type WalletTxDirection = 'credit' | 'debit';

export type WalletTxMethod =
  | 'NayaPay'
  | 'PhonePe'
  | 'USDT'
  | 'UPI'
  | 'Referral'
  | 'Admin';

export interface WalletTransaction {
  id: string;
  userId: string;
  username?: string;
  userName: string;
  userContact?: string;
  type: WalletTxType;
  status: WalletTxStatus;
  direction: WalletTxDirection;
  amountInr: number;
  amountUsdt?: number;
  method: WalletTxMethod;
  reference?: string;
  paymentScreenshotUrl?: string;
  accountName?: string;
  note?: string;
  sourceOrderId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicActivity {
  id: string;
  kind: 'verified_order' | 'new_listing';
  productId: string;
  productTitle: string;
  format: ProductFormat;
  createdAt: string;
}

export interface Coupon {
  code: string;
  percentOff: number;
  minOrderInr: number;
  active: boolean;
  note?: string;
  createdAt: string;
  updatedAt?: string;
}

export type DemoTestUserKind = 'google' | 'vault' | 'guest';

export type DemoTestStatus = 'active' | 'completed' | 'expired';

export interface DemoTestSession {
  id: string;
  userId: string;
  userKind: DemoTestUserKind;
  userName: string;
  username?: string;
  userContact?: string;
  productId: string;
  productTitle: string;
  productFormat: ProductFormat;
  status: DemoTestStatus;
  winsShown: number;
  maxWins: number;
  durationSeconds: number;
  startedAt: string;
  endsAt: string;
  completedAt?: string;
  deviceHint?: string;
  updatedAt?: string;
}

export const DEFAULT_DEPOSIT_INVITE_URL =
  'https://futureworldgm.com/register?invite=FWG01864811';
export const DEFAULT_DEPOSIT_INVITE_CODE = 'FWG01864811';
export const DEFAULT_REQUIRED_DEPOSIT_AMOUNT = 2000;

export type DepositGateStatus =
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED';

export type DepositGateVerificationSource =
  | 'manual'
  | 'admin'
  | 'webhook'
  | 'api';

export interface DepositGateClaim {
  id: string;
  userId: string;
  userName: string;
  userEmailOrPhone: string;
  productId: string;
  productTitle: string;
  inviteCode: string;
  inviteUrl: string;
  requiredDepositAmount: number;
  platformUid: string;
  claimedDepositAmount: number;
  transactionRef?: string;
  screenshotUrl?: string;
  status: DepositGateStatus;
  verificationSource: DepositGateVerificationSource;
  rejectionReason?: string;
  verifiedAt?: string;
  verifiedBy?: string;
  unlockedDownloadUrl?: string;
  attemptCount: number;
  createdAt: string;
  updatedAt?: string;
}

