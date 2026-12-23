import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  LogOut,
  Package,
  Search,
  Send,
  ShieldCheck,
  Tag,
  User,
  Wallet,
} from 'lucide-react';
import {
  convertInrToPkr,
  DEFAULT_PKR_PER_INR,
  formatProductTypeLabel,
  Order,
  OrderItem,
  Product,
  StoreSettings,
  UserProfile,
} from '../types/store';
import { lookupOrderById } from '../services/firestoreStore';
import { normalizeDownloadUrl } from '../utils/storage';
import {
  PaymentScreenshotLightbox,
  PaymentScreenshotThumbButton,
  ScreenshotLightboxTarget,
} from './PaymentScreenshotProof';

interface OrdersViewProps {
  orders: Order[];
  products?: Product[];
  storeSettings: StoreSettings;
  isGuest?: boolean;
  onBackToCatalog: () => void;
  onDownloadItem: (item: OrderItem) => void;
  onOrderFound?: (order: Order) => void;
}

export function OrdersView({
  orders,
  products = [],
  storeSettings,
  isGuest,
  onBackToCatalog,
  onDownloadItem,
  onOrderFound,
}: OrdersViewProps) {
  const [screenshotTarget, setScreenshotTarget] =
    useState<ScreenshotLightboxTarget | null>(null);
  const [trackInput, setTrackInput] = useState('');
  const [trackStatus, setTrackStatus] = useState<'idle' | 'loading' | 'not_found' | 'found'>('idle');
  const [trackError, setTrackError] = useState('');

  const handleTrackOrder = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = trackInput.trim();
    if (!cleaned) return;
    setTrackStatus('loading');
    setTrackError('');
    const found = await lookupOrderById(cleaned);
    if (!found) {
      setTrackStatus('not_found');
      setTrackError('Order not found. Double-check your full Order ID (e.g. ORD-123456-abcd1234).');
      return;
    }
    setTrackStatus('found');
    setTrackInput('');
    onOrderFound?.(found);
  };
  const telegramBase = (
    storeSettings.supportTelegramSupport ||
    storeSettings.supportTelegram ||
    ''
  ).trim();
  const telegramHrefBase = /^https?:\/\//i.test(telegramBase)
    ? telegramBase.replace(/\/+$/, '')
    : `https://t.me/${telegramBase.replace(/^@/, '')}`;

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      <button
        type="button"
        onClick={onBackToCatalog}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5 rounded-xl px-2 -ml-2 hover:bg-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Catalog</span>
      </button>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900">
            My Orders
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track payment verification and open or download your verified files &amp; videos.
          </p>
        </div>
        {isGuest && orders.length > 0 && (
          <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
            Saved on this device · Live status updates
          </span>
        )}
      </div>

      {/* Track Order by ID */}
      <form
        onSubmit={handleTrackOrder}
        className="mb-5 bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5"
      >
        <div className="flex items-center gap-2">
          <Search className="w-4 h-4 text-violet-700 shrink-0" />
          <p className="text-xs sm:text-sm font-semibold text-slate-900">
            Track Order by Order ID
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={trackInput}
            onChange={(e) => {
              setTrackInput(e.target.value);
              if (trackError) setTrackError('');
            }}
            placeholder="Paste Order ID (e.g. ORD-123456-abcd1234)"
            aria-label="Track Order ID"
            className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs sm:text-sm font-mono"
          />
          <button
            type="submit"
            disabled={trackStatus === 'loading' || !trackInput.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shrink-0"
          >
            {trackStatus === 'loading' ? 'Checking...' : 'Track Order'}
          </button>
        </div>
        {trackError && (
          <p className="text-xs font-medium text-red-600">{trackError}</p>
        )}
        {trackStatus === 'found' && (
          <p className="text-xs font-medium text-emerald-700">
            Order found and synced to your list below!
          </p>
        )}
      </form>

      {orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <Package className="w-6 h-6" />
          </div>
          <h2 className="font-display font-semibold text-base text-slate-900">
            No orders submitted yet
          </h2>
          <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto">
            Browse the catalog to download free Analysis PDFs or purchase a paid package via NayaPay (PKR), PhonePe (INR), or USDT (All World).
          </p>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="mt-5 min-h-[44px] px-5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold"
          >
            Browse Catalog
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isApproved = order.status === 'Verified / Approved';
            return (
              <article
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                      <span className="font-semibold text-slate-800">
                        {order.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Date(order.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-700 mt-1">
                      {order.buyerName} ·{' '}
                      <span className="text-slate-500">{order.buyerContact}</span>
                    </p>
                  </div>

                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      isApproved
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {isApproved ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    <span>{order.status}</span>
                  </div>
                </div>

                {/* Payment Metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                  <div>
                    <span className="text-slate-500 block">Payment Method</span>
                    <span className="font-semibold text-slate-900">
                      {order.paymentMethod}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Amount Paid</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {order.amountPaid}
                    </span>
                    {order.couponCode && (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        <Tag className="w-2.5 h-2.5" />
                        {order.couponCode}
                        {order.discountInr ? ` (-₹${order.discountInr})` : ''}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 block">Transaction ID</span>
                    <span className="font-mono font-semibold text-slate-900 break-all">
                      {order.transactionId}
                    </span>
                  </div>
                </div>

                {order.paymentScreenshotUrl && (
                  <div>
                    <PaymentScreenshotThumbButton
                      imageUrl={order.paymentScreenshotUrl}
                      label="View Attached Screenshot"
                      onClick={() =>
                        setScreenshotTarget({
                          title: `Order ${order.id}`,
                          subtitle: `${order.paymentMethod} · ${order.status}`,
                          imageUrl: order.paymentScreenshotUrl!,
                          amountLabel: order.amountPaid,
                          referenceLabel: `TID: ${order.transactionId}`,
                          statusLabel: order.status,
                        })
                      }
                    />
                  </div>
                )}

                {/* Items & Unlocked Downloads */}
                <div className="space-y-2.5">
                  {order.items.map((item) => {
                    const matchedProd = products.find(
                      (p) => p.id === item.productId
                    );
                    const resolvedUrl =
                      normalizeDownloadUrl(item.downloadUrl) ||
                      normalizeDownloadUrl(matchedProd?.downloadUrl);
                    const isWebLink = /^https?:\/\//i.test(resolvedUrl);
                    const hasDataLink = /^(data:|blob:)/i.test(resolvedUrl);

                    return (
                      <div
                        key={`${order.id}-${item.productId}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80"
                      >
                        <div className="min-w-0">
                          <p className="font-display font-semibold text-sm text-slate-900 truncate">
                            {item.title}
                          </p>
                          <p className="text-xs font-mono text-slate-500 truncate">
                            {formatProductTypeLabel(item.format)} · {item.fileName} · {item.fileSize}
                          </p>
                        </div>

                        {isApproved ? (
                          isWebLink ? (
                            <a
                              href={resolvedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 active:scale-[0.98] transition-all"
                            >
                              <ExternalLink className="w-4 h-4" />
                              <span>
                                {item.format === 'VIDEO'
                                  ? 'Open / Watch Video'
                                  : 'Open Download Link'}
                              </span>
                            </a>
                          ) : hasDataLink ? (
                            <button
                              type="button"
                              onClick={() => onDownloadItem(item)}
                              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 active:scale-[0.98] transition-all"
                            >
                              <Download className="w-4 h-4" />
                              <span>Download File</span>
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 shrink-0">
                              Direct link pending from Admin
                            </span>
                          )
                        ) : (
                          <span className="text-xs font-medium text-slate-500 shrink-0">
                            Unlocks after verification
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {!isApproved && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                    <span>
                      Usually verified within 5–15 minutes. Once approved, your download unlocks right here automatically.
                    </span>
                    <a
                      href={`${telegramHrefBase}?text=${encodeURIComponent(
                        `Hello, please verify my order ${order.id} (TID: ${order.transactionId})`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-sky-700 hover:underline"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send TID on Telegram</span>
                    </a>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <PaymentScreenshotLightbox
        target={screenshotTarget}
        onClose={() => setScreenshotTarget(null)}
      />
    </section>
  );
}

interface ProfileViewProps {
  user: UserProfile | null;
  orders: Order[];
  walletBalanceInr?: number;
  commissionPercent?: number;
  pkrPerInrRate?: number;
  onBackToCatalog: () => void;
  onOpenAuth: () => void;
  onUpdateProfile: (name: string, contact: string) => void;
  onSignOut: () => void;
  onGoToOrders: () => void;
  onGoToWallet?: () => void;
}

export function ProfileView({
  user,
  orders,
  walletBalanceInr = 0,
  commissionPercent = 10,
  pkrPerInrRate = DEFAULT_PKR_PER_INR,
  onBackToCatalog,
  onOpenAuth,
  onUpdateProfile,
  onSignOut,
  onGoToOrders,
  onGoToWallet,
}: ProfileViewProps) {
  const [name, setName] = useState(user?.name || '');
  const [contact, setContact] = useState(user?.contact || '');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
    setContact(user?.contact || '');
  }, [user?.id, user?.name, user?.contact]);

  const approvedCount = orders.filter(
    (o) => o.status === 'Verified / Approved'
  ).length;
  const pendingCount = orders.length - approvedCount;

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !contact.trim()) return;
    onUpdateProfile(name.trim(), contact.trim());
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      <button
        type="button"
        onClick={onBackToCatalog}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5 rounded-xl px-2 -ml-2 hover:bg-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Catalog</span>
      </button>

      {!user ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-700 flex items-center justify-center mx-auto mb-3">
            <User className="w-6 h-6" />
          </div>
          <h1 className="font-display font-bold text-xl text-slate-900">
            Sign in to Your Account
          </h1>
          <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto">
            Create an account with a simple username &amp; password so your orders and downloads stay saved permanently.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-5 min-h-[46px] px-6 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold"
          >
            Create Account / Sign In
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-violet-700 text-white font-display font-bold text-lg flex items-center justify-center">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h1 className="font-display font-bold text-xl text-slate-900">
                  {user.name}
                </h1>
                <p className="text-xs text-slate-500">
                  {user.username ? `@${user.username}` : user.email || user.contact} ·{' '}
                  {user.authProvider === 'google'
                    ? 'Verified Owner Account'
                    : 'Member Account'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={onGoToOrders}
              className="bg-white rounded-2xl border border-slate-200 p-4 text-left hover:border-violet-300 transition-colors"
            >
              <p className="text-xs text-slate-500">Total Orders</p>
              <p className="mt-1 font-display font-bold text-2xl text-slate-900 tabular-nums">
                {orders.length}
              </p>
            </button>
            <button
              type="button"
              onClick={onGoToOrders}
              className="bg-white rounded-2xl border border-slate-200 p-4 text-left hover:border-emerald-300 transition-colors"
            >
              <p className="text-xs text-slate-500">Verified</p>
              <p className="mt-1 font-display font-bold text-2xl text-emerald-600 tabular-nums">
                {approvedCount}
              </p>
            </button>
            <button
              type="button"
              onClick={onGoToOrders}
              className="bg-white rounded-2xl border border-slate-200 p-4 text-left hover:border-amber-300 transition-colors"
            >
              <p className="text-xs text-slate-500">Pending</p>
              <p className="mt-1 font-display font-bold text-2xl text-amber-600 tabular-nums">
                {pendingCount}
              </p>
            </button>
          </div>

          {onGoToWallet && (
            <button
              type="button"
              onClick={onGoToWallet}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3 text-left transition-colors shadow-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm sm:text-base">
                    Wallet &amp; Refer &amp; Earn ({commissionPercent}% Bonus)
                  </p>
                  <p className="text-xs text-emerald-100 truncate">
                    Deposit INR/USDT, withdraw balance, and share your referral link
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <span className="text-[11px] text-emerald-100 block">Balance</span>
                <span className="font-display font-extrabold text-lg block leading-tight">
                  ₹{walletBalanceInr.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] font-mono text-emerald-100/90">
                  ≈ Rs {convertInrToPkr(walletBalanceInr, pkrPerInrRate).toLocaleString('en-PK')} PKR
                </span>
              </div>
            </button>
          )}

          {/* Update Contact Form */}
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-base text-slate-900">
                Account & Delivery Contact
              </h2>
              {savedNotice && (
                <span className="text-xs font-semibold text-emerald-600 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Telegram ID
                </label>
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              Update Details
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
