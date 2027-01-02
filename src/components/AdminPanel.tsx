import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  Download,
  Eye,
  Gift,
  ImageUp,
  Link2,
  Lock,
  Mail,
  MousePointerClick,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PHONEPE_QR_PATH,
  DEFAULT_PRODUCTS,
  DEFAULT_STORE_SETTINGS,
  PRESET_IMAGES,
} from '../data/defaultStore';
import {
  deleteCouponFromFirestore,
  fetchSingleProductDeliverable,
  normalizeCouponCode,
  saveCouponToFirestore,
  subscribeCoupons,
} from '../services/firestoreStore';
import { buildProductShareUrl } from '../services/walletStore';
import { normalizeDemoVideoUrl, resolveDemoVideo } from '../utils/demoVideo';
import {
  convertPkrToInr,
  convertPkrToUsdt,
  Coupon,
  DEFAULT_DEPOSIT_INVITE_CODE,
  DEFAULT_DEPOSIT_INVITE_URL,
  DEFAULT_PKR_PER_INR,
  DEFAULT_PKR_PER_USDT,
  DEFAULT_REQUIRED_DEPOSIT_AMOUNT,
  DepositGateClaim,
  formatProductTypeLabel,
  Order,
  OrderStatus,
  PaymentSettings,
  Product,
  ProductFormat,
  ProductStats,
  DemoTestSession,
  ReferralSettings,
  StoreDataBackup,
  StoreSettings,
  SupportTicket,
  UserProfile,
  WalletTransaction,
} from '../types/store';
import {
  compressProductImageForStorage,
  encodeQrImageForStorage,
} from '../utils/qrDecoder';
import {
  buildBackupPayload,
  copyTextReliable,
  loadAdminTab,
  normalizeDownloadUrl,
  saveAdminTab,
} from '../utils/storage';
import { checkOrderAlertStatus } from '../utils/orderAlerts';
import { AdminDemoHistoryTab } from './AdminDemoHistoryTab';
import { AdminDepositGateTab } from './AdminDepositGateTab';
import { AdminSupportInbox } from './AdminSupportInbox';
import { AdminTelegramBotTab } from './AdminTelegramBotTab';
import { AdminWalletAndReferralTab } from './AdminWalletAndReferralTab';
import { normalizeDemoPredictorUrl } from '../services/demoTestStore';
import {
  normalizeHttpsUrl,
  normalizeInviteCode,
} from '../services/depositGateStore';
import { PaymentQrBox } from './PaymentQrBox';
import {
  PaymentScreenshotLightbox,
  PaymentScreenshotThumbButton,
  ScreenshotLightboxTarget,
} from './PaymentScreenshotProof';
import { ResilientImage } from './ResilientImage';

interface AdminPanelProps {
  storeSettings: StoreSettings;
  paymentSettings: PaymentSettings;
  products: Product[];
  orders: Order[];
  members: UserProfile[];
  adminDeliverables: Record<string, string>;
  productStats: Record<string, ProductStats>;
  supportTickets: SupportTicket[];
  referralSettings: ReferralSettings;
  walletTransactions: WalletTransaction[];
  demoSessions: DemoTestSession[];
  depositClaims: DepositGateClaim[];
  adminEmail: string;
  isCloudSeeded: boolean;
  onBackToCatalog: () => void;
  onLockAdmin: () => void;
  onSaveStoreSettings: (next: StoreSettings) => Promise<void>;
  onSavePaymentSettings: (next: PaymentSettings) => Promise<void>;
  onSaveReferralSettings: (next: ReferralSettings) => Promise<void>;
  onSaveProduct: (product: Product, isNew: boolean) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onClearAllProducts: () => Promise<void>;
  onUpdateOrderStatus: (order: Order, status: OrderStatus) => Promise<void>;
  onDeleteOrder: (orderId: string) => Promise<void>;
  onSeedDefaultCatalog: () => Promise<void>;
  onImportBackup: (backup: StoreDataBackup) => Promise<void>;
  onNotify: (msg: string) => void;
}

type AdminTab =
  | 'orders'
  | 'wallet'
  | 'support'
  | 'telegram'
  | 'demos'
  | 'deposit_gate'
  | 'analytics'
  | 'members'
  | 'products'
  | 'store'
  | 'payments'
  | 'backup';

const EMPTY_PRODUCT: Product = {
  id: '',
  brandPrefix: 'AWE',
  format: 'HTML',
  fileSize: '500 KB',
  fileName: 'COLOR_PREDICTION_ANALYSIS.pdf',
  title: '',
  subtitle: 'Password ke liye DM karein',
  description: '',
  isFree: false,
  pricePkr: 500,
  originalPricePkr: 650,
  priceUsdt: 1.8,
  discountBadge: '20% OFF',
  offerTag: 'Launch Offer',
  deliveryNote: 'Direct Verified',
  noteBox: '',
  bonusNote: '',
  previewImage: PRESET_IMAGES[0].url,
  thumbnails: [
    PRESET_IMAGES[0].url,
    PRESET_IMAGES[3].url,
    PRESET_IMAGES[4].url,
  ],
  downloadUrl: '',
  demoVideoUrl: '',
  demoPredictorUrl: '',
  depositGateEnabled: false,
  requiredDepositAmount: DEFAULT_REQUIRED_DEPOSIT_AMOUNT,
  depositInviteUrl: DEFAULT_DEPOSIT_INVITE_URL,
  depositInviteCode: DEFAULT_DEPOSIT_INVITE_CODE,
  createdAt: '',
};

function isoToLocalDatetimeInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function AdminPanel({
  storeSettings,
  paymentSettings,
  products,
  orders,
  members,
  adminDeliverables,
  productStats,
  supportTickets,
  isCloudSeeded,
  onBackToCatalog,
  onLockAdmin,
  onSaveStoreSettings,
  referralSettings,
  walletTransactions,
  demoSessions,
  depositClaims,
  adminEmail,
  onSavePaymentSettings,
  onSaveReferralSettings,
  onSaveProduct,
  onDeleteProduct,
  onClearAllProducts,
  onUpdateOrderStatus,
  onDeleteOrder,
  onSeedDefaultCatalog,
  onImportBackup,
  onNotify,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(() => loadAdminTab());
  const [memberSearch, setMemberSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [screenshotTarget, setScreenshotTarget] =
    useState<ScreenshotLightboxTarget | null>(null);
  const [emailAlertsConfigured, setEmailAlertsConfigured] = useState<
    boolean | null
  >(null);

  useEffect(() => {
    saveAdminTab(activeTab);
  }, [activeTab]);

  useEffect(() => {
    let active = true;
    checkOrderAlertStatus()
      .then((res) => {
        if (active) setEmailAlertsConfigured(res.configured);
      })
      .catch(() => {
        if (active) setEmailAlertsConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const [storeDraft, setStoreDraft] = useState<StoreSettings>(storeSettings);
  const [paymentDraft, setPaymentDraft] =
    useState<PaymentSettings>(paymentSettings);

  useEffect(() => {
    setStoreDraft(storeSettings);
  }, [storeSettings]);

  useEffect(() => {
    setPaymentDraft(paymentSettings);
  }, [paymentSettings]);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(
    null
  );
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [copiedProdLinkId, setCopiedProdLinkId] = useState<string | null>(null);
  const [uploadingQrField, setUploadingQrField] = useState<
    'nayapayQrUrl' | 'phonepeQrUrl' | 'usdtQrUrl' | null
  >(null);
  const [uploadingSlideIdx, setUploadingSlideIdx] = useState<number | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const pendingOrdersCount = orders.filter(
    (o) => o.status === 'Pending Verification'
  ).length;

  const unreadSupportCount = supportTickets.filter(
    (t) => t.unreadByAdmin
  ).length;

  const pendingWalletCount = walletTransactions.filter(
    (t) => t.status === 'Pending'
  ).length;

  const pendingDepositGateCount = depositClaims.filter(
    (c) => c.status === 'PENDING_VERIFICATION'
  ).length;

  const handleSaveStoreForm = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveStoreSettings({
        ...storeDraft,
        supportPhone: '',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSavePaymentForm = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSavePaymentSettings(paymentDraft);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadQrImage = async (
    field: 'nayapayQrUrl' | 'phonepeQrUrl' | 'usdtQrUrl',
    label: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingQrField(field);
    try {
      const encodedValue = await encodeQrImageForStorage(file, 115000);
      const nextPayments: PaymentSettings = {
        ...paymentDraft,
        [field]: encodedValue,
      };
      setPaymentDraft(nextPayments);
      await onSavePaymentSettings(nextPayments);
      onNotify(`${label} manual QR saved and live on Checkout!`);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : `Could not upload ${label} QR code image.`
      );
    } finally {
      setUploadingQrField(null);
    }
  };

  const handleResetQrField = async (
    field: 'nayapayQrUrl' | 'phonepeQrUrl' | 'usdtQrUrl',
    label: string,
    resetValue = ''
  ) => {
    const nextPayments: PaymentSettings = {
      ...paymentDraft,
      [field]: resetValue,
    };
    setPaymentDraft(nextPayments);
    setSaving(true);
    try {
      await onSavePaymentSettings(nextPayments);
      onNotify(
        field === 'phonepeQrUrl'
          ? `${label} QR restored to default.`
          : `${label} QR reset to auto-generated.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUploadSlideImage = async (
    slideIdx: number,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingProduct) return;

    setUploadingSlideIdx(slideIdx);
    try {
      const compressed = await compressProductImageForStorage(file, 75000);
      setEditingProduct((prev) => {
        if (!prev) return prev;
        const nextThumbs = [
          prev.thumbnails?.[0] || prev.previewImage || '',
          prev.thumbnails?.[1] || '',
          prev.thumbnails?.[2] || '',
        ];
        nextThumbs[slideIdx] = compressed;
        return {
          ...prev,
          previewImage: slideIdx === 0 ? compressed : prev.previewImage,
          thumbnails: nextThumbs,
        };
      });
      onNotify(`Slide ${slideIdx + 1} image added! Click "Save to Cloud" to publish.`);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : `Could not upload Slide ${slideIdx + 1} image.`
      );
    } finally {
      setUploadingSlideIdx(null);
    }
  };

  const startCreateProduct = () => {
    setIsCreatingNew(true);
    setEditingProduct({
      ...EMPTY_PRODUCT,
      id: `prod-${Date.now()}`,
      priceUsdt: convertPkrToUsdt(
        EMPTY_PRODUCT.pricePkr,
        paymentSettings.pkrPerUsdtRate
      ),
      thumbnails: [PRESET_IMAGES[0].url, '', ''],
      createdAt: new Date().toISOString(),
    });
  };

  const startEditProduct = (product: Product) => {
    setIsCreatingNew(false);
    const knownDeliverable = adminDeliverables[product.id];
    const resolvedUrl =
      product.isFree
        ? product.downloadUrl
        : knownDeliverable ?? product.downloadUrl ?? '';
    const slide1 = product.previewImage || product.thumbnails?.[0] || '';
    const slide2 = product.thumbnails?.[1] || '';
    const slide3 = product.thumbnails?.[2] || '';
    const resolvedUsdt =
      !product.isFree &&
      product.pricePkr > 0 &&
      (!product.priceUsdt || product.priceUsdt <= 0)
        ? convertPkrToUsdt(product.pricePkr, paymentSettings.pkrPerUsdtRate)
        : product.priceUsdt;
    setEditingProduct({
      ...product,
      format: product.format === 'TOOL' ? 'PDF' : product.format,
      priceUsdt: resolvedUsdt,
      previewImage: slide1,
      downloadUrl: resolvedUrl,
      thumbnails: [
        slide1,
        slide2 && slide2 !== slide1 ? slide2 : '',
        slide3 && slide3 !== slide1 && slide3 !== slide2 ? slide3 : '',
      ],
    });

    if (!product.isFree && !normalizeDownloadUrl(resolvedUrl)) {
      fetchSingleProductDeliverable(product.id)
        .then((fetchedUrl) => {
          const clean = normalizeDownloadUrl(fetchedUrl);
          if (!clean) return;
          setEditingProduct((prev) =>
            prev && prev.id === product.id && !prev.downloadUrl.trim()
              ? { ...prev, downloadUrl: clean }
              : prev
          );
        })
        .catch(() => undefined);
    }
  };

  const startDuplicateProduct = (product: Product) => {
    setIsCreatingNew(true);
    const knownDeliverable = adminDeliverables[product.id];
    const resolvedUrl = product.isFree
      ? product.downloadUrl
      : knownDeliverable ?? product.downloadUrl ?? '';
    const slide1 = product.previewImage || product.thumbnails?.[0] || '';
    const slide2 = product.thumbnails?.[1] || '';
    const slide3 = product.thumbnails?.[2] || '';
    setEditingProduct({
      ...product,
      id: `prod-${Date.now().toString(36)}`,
      title: `${product.title} (Copy)`.slice(0, 140),
      format: product.format === 'TOOL' ? 'PDF' : product.format,
      previewImage: slide1,
      downloadUrl: resolvedUrl,
      thumbnails: [
        slide1,
        slide2 && slide2 !== slide1 ? slide2 : '',
        slide3 && slide3 !== slide1 && slide3 !== slide2 ? slide3 : '',
      ],
      createdAt: new Date().toISOString(),
    });
    onNotify('Duplicated product — edit details and save to publish.');
  };

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [couponCodeDraft, setCouponCodeDraft] = useState('');
  const [couponPercentDraft, setCouponPercentDraft] = useState('20');
  const [couponMinInrDraft, setCouponMinInrDraft] = useState('0');
  const [couponNoteDraft, setCouponNoteDraft] = useState('');
  const [couponSaving, setCouponSaving] = useState(false);

  useEffect(() => {
    const unsub = subscribeCoupons(setCoupons);
    return unsub;
  }, []);

  const handleAddCoupon = async (e: FormEvent) => {
    e.preventDefault();
    const code = normalizeCouponCode(couponCodeDraft);
    if (code.length < 3) {
      onNotify('Promo code must be at least 3 letters/numbers.');
      return;
    }
    setCouponSaving(true);
    try {
      await saveCouponToFirestore({
        code,
        percentOff: Number(couponPercentDraft) || 20,
        minOrderInr: Number(couponMinInrDraft) || 0,
        active: true,
        note: couponNoteDraft,
        isNew: !coupons.some((c) => c.code === code),
      });
      setCouponCodeDraft('');
      setCouponNoteDraft('');
      onNotify(`Promo code ${code} saved.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save promo code.');
    } finally {
      setCouponSaving(false);
    }
  };

  const handleSaveProductForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    const slide1 = (
      editingProduct.thumbnails?.[0] ||
      editingProduct.previewImage ||
      PRESET_IMAGES[0].url
    ).trim();
    const cleanSlides = [
      slide1,
      (editingProduct.thumbnails?.[1] || '').trim(),
      (editingProduct.thumbnails?.[2] || '').trim(),
    ].filter(Boolean);

    const normalized: Product = {
      ...editingProduct,
      previewImage: slide1,
      pricePkr: editingProduct.isFree ? 0 : Number(editingProduct.pricePkr) || 0,
      priceUsdt: editingProduct.isFree
        ? 0
        : Number(editingProduct.priceUsdt) || 0,
      originalPricePkr: editingProduct.isFree
        ? undefined
        : editingProduct.originalPricePkr
        ? Number(editingProduct.originalPricePkr)
        : undefined,
      discountBadge: editingProduct.isFree
        ? 'FREE'
        : editingProduct.discountBadge?.trim() || undefined,
      demoVideoUrl: normalizeDemoVideoUrl(editingProduct.demoVideoUrl) || undefined,
      demoPredictorUrl:
        normalizeDemoPredictorUrl(editingProduct.demoPredictorUrl) || undefined,
      depositGateEnabled: Boolean(editingProduct.depositGateEnabled),
      requiredDepositAmount: editingProduct.depositGateEnabled
        ? Math.max(
            1,
            Math.round(
              Number(editingProduct.requiredDepositAmount) ||
                DEFAULT_REQUIRED_DEPOSIT_AMOUNT
            )
          )
        : undefined,
      depositInviteUrl: editingProduct.depositGateEnabled
        ? normalizeHttpsUrl(editingProduct.depositInviteUrl) ||
          DEFAULT_DEPOSIT_INVITE_URL
        : undefined,
      depositInviteCode: editingProduct.depositGateEnabled
        ? normalizeInviteCode(editingProduct.depositInviteCode) ||
          DEFAULT_DEPOSIT_INVITE_CODE
        : undefined,
      thumbnails: cleanSlides.length > 0 ? cleanSlides : [slide1],
    };

    setSaving(true);
    try {
      await onSaveProduct(normalized, isCreatingNew);
      setEditingProduct(null);
      setIsCreatingNew(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProd = async (id: string) => {
    setSaving(true);
    try {
      await onDeleteProduct(id);
      setConfirmDeleteProdId(null);
    } catch {
      // toast already handled in App
    } finally {
      setSaving(false);
    }
  };

  const handleClearAll = async () => {
    setSaving(true);
    try {
      await onClearAllProducts();
      setConfirmClearAll(false);
      setConfirmDeleteProdId(null);
    } catch {
      // toast already handled in App
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const productsWithUrls = products.map((p) => ({
      ...p,
      downloadUrl: p.isFree
        ? p.downloadUrl
        : adminDeliverables[p.id] ?? p.downloadUrl,
    }));
    const payload = buildBackupPayload(
      storeSettings,
      paymentSettings,
      productsWithUrls,
      orders
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expert-store-backup-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('Store backup exported as JSON.');
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as StoreDataBackup;
        if (
          !parsed ||
          !parsed.storeSettings ||
          !parsed.paymentSettings ||
          !Array.isArray(parsed.products)
        ) {
          onNotify('Invalid backup JSON file structure.');
          return;
        }
        setSaving(true);
        await onImportBackup(parsed);
        setStoreDraft(parsed.storeSettings);
        setPaymentDraft(parsed.paymentSettings);
      } catch {
        onNotify('Could not read JSON file. Please check the file format.');
      } finally {
        setSaving(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetDefaults = async () => {
    setSaving(true);
    try {
      const defaultBackup: StoreDataBackup = {
        version: 1,
        exportedAt: new Date().toISOString(),
        storeSettings: DEFAULT_STORE_SETTINGS,
        paymentSettings: DEFAULT_PAYMENT_SETTINGS,
        products: DEFAULT_PRODUCTS,
        orders: [],
      };
      await onImportBackup(defaultBackup);
      setStoreDraft(DEFAULT_STORE_SETTINGS);
      setPaymentDraft(DEFAULT_PAYMENT_SETTINGS);
      setConfirmReset(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToCatalog}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Storefront</span>
          </button>
          <div>
            <h1 className="font-display font-bold text-xl sm:text-2xl text-slate-900">
              Admin & Live Cloud Editor
            </h1>
            <p className="text-xs text-slate-500">
              All changes sync live to Firebase Firestore for every visitor.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLockAdmin}
          className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Lock Admin Mode</span>
        </button>
      </div>

      {/* First-time Cloud Initialization Banner */}
      {!isCloudSeeded && (
        <div className="mb-5 rounded-2xl bg-violet-50 border border-violet-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-display font-semibold text-sm text-violet-950">
              Publish Starter Catalog to Live Cloud
            </p>
            <p className="text-xs text-violet-800 mt-0.5">
              Your live Firestore database is empty right now. Click once to publish the 6 starter products, store settings, and payment details so all users see them live.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSeedDefaultCatalog();
              } finally {
                setSaving(false);
              }
            }}
            className="min-h-[44px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0"
          >
            <CloudUpload className="w-4 h-4" />
            <span>{saving ? 'Publishing...' : 'Publish Starter Store Now'}</span>
          </button>
        </div>
      )}

      {/* Admin Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-5">
        {(
          [
            {
              id: 'orders',
              label:
                pendingOrdersCount > 0
                  ? `Orders (${pendingOrdersCount} Pending)`
                  : `Orders (${orders.length})`,
            },
            {
              id: 'wallet',
              label:
                pendingWalletCount > 0
                  ? `Wallet & Refer (${pendingWalletCount} Pending)`
                  : 'Wallet & Refer',
            },
            {
              id: 'support',
              label:
                unreadSupportCount > 0
                  ? `Support (${unreadSupportCount} New)`
                  : `Support (${supportTickets.length})`,
            },
            { id: 'telegram', label: 'Telegram Bot' },
            { id: 'demos', label: `Demo History (${demoSessions.length})` },
            {
              id: 'deposit_gate',
              label:
                pendingDepositGateCount > 0
                  ? `Invite Gate (${pendingDepositGateCount} Pending)`
                  : `Invite Gate (${depositClaims.length})`,
            },
            { id: 'analytics', label: 'Views & Clicks' },
            { id: 'members', label: `Members (${members.length})` },
            { id: 'products', label: `Products (${products.length})` },
            { id: 'store', label: 'Store & Support' },
            { id: 'payments', label: 'NayaPay / PhonePe / USDT' },
            { id: 'backup', label: 'Backup & Reset' },
          ] as { id: AdminTab; label: string }[]
        ).map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                setEditingProduct(null);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-violet-700 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB: WALLET & REFER & EARN */}
      {activeTab === 'wallet' && (
        <AdminWalletAndReferralTab
          referralSettings={referralSettings}
          transactions={walletTransactions}
          members={members}
          orders={orders}
          pkrPerInrRate={paymentSettings.pkrPerInrRate}
          onSaveSettings={onSaveReferralSettings}
          onNotify={onNotify}
        />
      )}

      {/* TAB: CUSTOMER SUPPORT INBOX */}
      {activeTab === 'support' && (
        <AdminSupportInbox tickets={supportTickets} onNotify={onNotify} />
      )}

      {/* TAB: TELEGRAM BOT AUTO-SENDER */}
      {activeTab === 'telegram' && (
        <AdminTelegramBotTab
          defaultStoreUrl={referralSettings.publicSiteUrl}
          onNotify={onNotify}
        />
      )}

      {/* TAB: DEMO TEST HISTORY */}
      {activeTab === 'demos' && (
        <AdminDemoHistoryTab sessions={demoSessions} onNotify={onNotify} />
      )}

      {/* TAB: DEPOSIT-GATED INVITE UNLOCK QUEUE */}
      {activeTab === 'deposit_gate' && (
        <AdminDepositGateTab
          claims={depositClaims}
          products={products}
          adminEmail={adminEmail}
          onNotify={onNotify}
        />
      )}

      {/* TAB 1: ANALYTICS (ADMIN-ONLY) */}
      {activeTab === 'analytics' && (() => {
        const totals = products.reduce(
          (acc, p) => {
            const st = productStats[p.id];
            acc.views += st?.views || 0;
            acc.uniqueVisitors += st?.uniqueVisitors || 0;
            acc.clicks += st?.clicks || 0;
            acc.buyClicks += st?.buyClicks || 0;
            return acc;
          },
          { views: 0, uniqueVisitors: 0, clicks: 0, buyClicks: 0 }
        );
        const orderCounts: Record<string, number> = {};
        orders.forEach((o) => {
          o.items.forEach((it) => {
            orderCounts[it.productId] =
              (orderCounts[it.productId] || 0) + (it.quantity || 1);
          });
        });
        const rankedProducts = [...products].sort((a, b) => {
          const sa = productStats[a.id];
          const sb = productStats[b.id];
          const scoreB = (sb?.views || 0) + (sb?.clicks || 0) + (sb?.buyClicks || 0) * 2;
          const scoreA = (sa?.views || 0) + (sa?.clicks || 0) + (sa?.buyClicks || 0) * 2;
          return scoreB - scoreA;
        });

        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <Eye className="w-3.5 h-3.5 text-violet-600" />
                  <span>Total Views</span>
                </div>
                <p className="font-display font-extrabold text-2xl text-slate-900 tabular-nums mt-1">
                  {totals.views.toLocaleString()}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <Users className="w-3.5 h-3.5 text-sky-600" />
                  <span>Unique Visitors</span>
                </div>
                <p className="font-display font-extrabold text-2xl text-slate-900 tabular-nums mt-1">
                  {totals.uniqueVisitors.toLocaleString()}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <MousePointerClick className="w-3.5 h-3.5 text-amber-600" />
                  <span>Product Clicks</span>
                </div>
                <p className="font-display font-extrabold text-2xl text-slate-900 tabular-nums mt-1">
                  {totals.clicks.toLocaleString()}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <ShoppingCart className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Buy / Download Clicks</span>
                </div>
                <p className="font-display font-extrabold text-2xl text-slate-900 tabular-nums mt-1">
                  {totals.buyClicks.toLocaleString()}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-violet-700" />
                  <h2 className="font-display font-bold text-sm sm:text-base text-slate-900">
                    Per-Offer Activity (Admin Only)
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  Private — hidden from buyers &amp; guests
                </span>
              </div>

              {rankedProducts.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  No products found yet.
                </p>
              ) : (
                <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                  <table className="w-full text-left border-collapse min-w-[540px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-mono uppercase text-slate-500">
                        <th className="py-2 pr-3">Product / Offer</th>
                        <th className="py-2 px-2 text-right">Views</th>
                        <th className="py-2 px-2 text-right">Visitors</th>
                        <th className="py-2 px-2 text-right">Clicks</th>
                        <th className="py-2 px-2 text-right">Buy Clicks</th>
                        <th className="py-2 pl-2 text-right">Orders</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                      {rankedProducts.map((p) => {
                        const st = productStats[p.id];
                        const ordCount = orderCounts[p.id] || 0;
                        return (
                          <tr key={p.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-10 h-8 rounded-lg overflow-hidden bg-slate-50 border border-slate-100 shrink-0">
                                  <ResilientImage
                                    src={p.previewImage}
                                    alt={p.title}
                                    format={p.format}
                                    className="w-full h-full object-contain"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 truncate max-w-[200px] sm:max-w-[260px]">
                                    {p.title}
                                  </p>
                                  <p className="text-[11px] font-mono text-slate-500">
                                    {formatProductTypeLabel(p.format)} ·{' '}
                                    {p.isFree
                                      ? 'FREE'
                                      : `₹${convertPkrToInr(p.pricePkr, paymentSettings.pkrPerInrRate).toLocaleString('en-IN')}`}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-800 tabular-nums">
                              {(st?.views || 0).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-sky-700 tabular-nums">
                              {(st?.uniqueVisitors || 0).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-amber-700 tabular-nums">
                              {(st?.clicks || 0).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                              {(st?.buyClicks || 0).toLocaleString()}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono font-bold text-violet-700 tabular-nums">
                              {ordCount}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB 1: ORDERS */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {emailAlertsConfigured === false && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
              <Mail className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <strong>Gmail Alerts &amp; Email Approve:</strong> Add your 16-character Google App Password as{' '}
                <code className="px-1 py-0.5 rounded bg-amber-100 font-mono text-[11px]">
                  GMAIL_APP_PASSWORD
                </code>{' '}
                in Settings → Secrets to receive every new order &amp; approve directly from{' '}
                <strong className="font-mono">
                  colourtradingofficial786@gmail.com
                </strong>
                .
              </p>
            </div>
          )}
          {/* Compact Sales Report & CSV Export */}
          {orders.length > 0 &&
            (() => {
              const rate = paymentSettings.pkrPerInrRate;
              const now = new Date();
              const todayStart = new Date(
                now.getFullYear(),
                now.getMonth(),
                now.getDate()
              ).getTime();
              const weekStart = todayStart - 6 * 86400000;
              const verified = orders.filter(
                (o) => o.status === 'Verified / Approved'
              );
              let todayInr = 0;
              let weekInr = 0;
              let totalInr = 0;
              let totalPkr = 0;
              const productTallies = new Map<
                string,
                { title: string; count: number; revInr: number }
              >();
              for (const o of verified) {
                const oInr = convertPkrToInr(o.totalPkr, rate);
                const t = new Date(o.createdAt).getTime();
                totalInr += oInr;
                totalPkr += Number(o.totalPkr) || 0;
                if (t >= todayStart) todayInr += oInr;
                if (t >= weekStart) weekInr += oInr;
                for (const item of o.items) {
                  const key = item.productId || item.title;
                  const prev = productTallies.get(key) || {
                    title: item.title,
                    count: 0,
                    revInr: 0,
                  };
                  prev.count += item.quantity || 1;
                  prev.revInr += convertPkrToInr(
                    item.pricePkr * (item.quantity || 1),
                    rate
                  );
                  productTallies.set(key, prev);
                }
              }
              const topProducts = Array.from(productTallies.values())
                .sort((a, b) => b.count - a.count || b.revInr - a.revInr)
                .slice(0, 3);

              const handleExportOrdersCsv = () => {
                const headers = [
                  'Order ID',
                  'Date',
                  'Status',
                  'Buyer Name',
                  'Telegram / Contact',
                  'Email',
                  'Payment Method',
                  'Amount Paid',
                  'TID',
                  'Discount Code',
                  'Discount INR',
                  'Total INR',
                  'Total PKR',
                  'Total USDT',
                  'Items',
                  'Referred By',
                ];
                const rows = orders.map((o) => [
                  o.id,
                  o.createdAt,
                  o.status,
                  o.buyerName,
                  o.buyerContact,
                  o.buyerEmail || '',
                  o.paymentMethod,
                  o.amountPaid,
                  o.transactionId,
                  o.couponCode || '',
                  o.discountInr || 0,
                  convertPkrToInr(o.totalPkr, rate),
                  Math.round(o.totalPkr || 0),
                  o.totalUsdt || 0,
                  o.items.map((it) => `${it.title} x${it.quantity}`).join('; '),
                  o.referredByCode || '',
                ]);
                const csv = [headers, ...rows]
                  .map((r) => r.map(csvSafeCell).join(','))
                  .join('\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `expert-store-orders-${new Date()
                  .toISOString()
                  .slice(0, 10)}.csv`;
                link.click();
                URL.revokeObjectURL(url);
                onNotify('Orders exported as CSV.');
              };

              return (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-slate-900 text-cyan-300 flex items-center justify-center shrink-0">
                        <TrendingUp className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-display font-bold text-sm text-slate-900">
                          Sales Report ({verified.length} Verified)
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Real verified revenue · ₹{totalInr.toLocaleString('en-IN')} INR (≈ Rs {Math.round(totalPkr).toLocaleString('en-PK')} PKR)
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportOrdersCsv}
                      className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Orders CSV</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                        Today
                      </p>
                      <p className="font-display font-extrabold text-base sm:text-lg text-emerald-950 tabular-nums">
                        ₹{todayInr.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="rounded-xl bg-teal-50/70 border border-teal-200/80 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-teal-700">
                        Last 7 Days
                      </p>
                      <p className="font-display font-extrabold text-base sm:text-lg text-teal-950 tabular-nums">
                        ₹{weekInr.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        All Verified
                      </p>
                      <p className="font-display font-extrabold text-base sm:text-lg text-slate-900 tabular-nums">
                        ₹{totalInr.toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>

                  {topProducts.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
                        Top Selling Products
                      </p>
                      <div className="space-y-1">
                        {topProducts.map((tp, idx) => (
                          <div
                            key={`${tp.title}-${idx}`}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="truncate text-slate-800 font-medium">
                              {idx + 1}. {tp.title}
                            </span>
                            <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                              {tp.count} sold · ₹{tp.revInr.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

          {orders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No customer orders submitted yet. Orders from Checkout will appear here live for TID verification.
            </div>
          ) : (
            orders.map((order) => {
              const isApproved = order.status === 'Verified / Approved';
              const member = members.find((m) => m.id === order.userId);
              const displayUsername = order.buyerUsername || member?.username;
              const displayEmail = order.buyerEmail || member?.email || '';
              return (
                <div
                  key={order.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                        <span className="font-bold text-slate-900">
                          {order.id}
                        </span>
                        {displayUsername ? (
                          <span className="px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200 text-violet-700 font-semibold">
                            Username: @{displayUsername}
                          </span>
                        ) : order.userId.startsWith('g_') ? (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
                            Guest Buyer
                          </span>
                        ) : null}
                        {order.referredByCode && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                            Ref: @{order.referredByCode}
                            {order.referralCredited && order.referralCommissionInr
                              ? ` (+₹${order.referralCommissionInr} paid)`
                              : ''}
                          </span>
                        )}
                        <span>·</span>
                        <span>
                          {new Date(order.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 mt-1">
                        {order.buyerName} —{' '}
                        <span className="font-normal text-slate-600">
                          {order.buyerContact}
                        </span>
                      </p>
                      {displayEmail && (
                        <p className="text-xs font-mono text-slate-700 mt-0.5 inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                          <span>{displayEmail}</span>
                        </p>
                      )}
                      <p className="text-xs font-mono text-slate-600 mt-1">
                        {order.paymentMethod} · Paid: {order.amountPaid} · TID:{' '}
                        <strong className="text-slate-900">
                          {order.transactionId}
                        </strong>
                      </p>
                      {order.couponCode && (
                        <p className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-mono font-semibold text-emerald-800">
                          <Tag className="w-3 h-3 shrink-0" />
                          <span>
                            Code: {order.couponCode}
                            {order.discountInr ? ` (-₹${order.discountInr})` : ''}
                          </span>
                        </p>
                      )}
                      {order.paymentScreenshotUrl && (
                        <div className="mt-2.5">
                          <PaymentScreenshotThumbButton
                            imageUrl={order.paymentScreenshotUrl}
                            label="View Payment Screenshot"
                            onClick={() =>
                              setScreenshotTarget({
                                title: `Order ${order.id}`,
                                subtitle: `${order.buyerName}${displayUsername ? ` (@${displayUsername})` : ''} · ${order.paymentMethod}`,
                                imageUrl: order.paymentScreenshotUrl!,
                                amountLabel: order.amountPaid,
                                referenceLabel: `TID: ${order.transactionId}`,
                                statusLabel: order.status,
                                approveLabel: 'Verify & Approve Order',
                                onApprove: !isApproved
                                  ? () =>
                                      onUpdateOrderStatus(
                                        order,
                                        'Verified / Approved'
                                      )
                                  : undefined,
                              })
                            }
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isApproved ? (
                        <>
                          {order.items.some((item) => {
                            const orderLink = normalizeDownloadUrl(
                              item.downloadUrl
                            );
                            const adminLink = normalizeDownloadUrl(
                              adminDeliverables[item.productId]
                            );
                            return (
                              !orderLink ||
                              (Boolean(adminLink) && adminLink !== orderLink)
                            );
                          }) && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateOrderStatus(order, 'Verified / Approved')
                              }
                              className="min-h-[40px] px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Sync Link</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOrderStatus(order, 'Pending Verification')
                            }
                            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Verified / Approved</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrderStatus(order, 'Verified / Approved')
                          }
                          className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Verify & Approve Order</span>
                        </button>
                      )}

                      {!isApproved && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 px-2">
                          <Clock className="w-3.5 h-3.5" />
                          Pending
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onDeleteOrder(order.id)}
                        aria-label={`Delete order ${order.id}`}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-xs text-slate-600">
                    {order.items.map((item) => {
                      const itemLink = normalizeDownloadUrl(item.downloadUrl);
                      return (
                        <span
                          key={item.productId}
                          className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 font-mono inline-flex items-center gap-1.5"
                        >
                          <span>
                            {item.title} ({item.fileName}) × {item.quantity}
                          </span>
                          {isApproved && (
                            <span
                              className={
                                itemLink
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-amber-700 font-semibold'
                              }
                            >
                              {itemLink ? '· Link OK' : '· No link'}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: REGISTERED MEMBERS */}
      {activeTab === 'members' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display font-bold text-sm sm:text-base text-slate-900">
                  Saved Members ({members.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Every member who signed up with username &amp; password is saved permanently in Cloud Firestore.
                </p>
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search name, @username, contact..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs"
              />
            </div>
          </div>

          {(() => {
            const q = memberSearch.trim().toLowerCase();
            const filteredMembers = members.filter((m) => {
              if (!q) return true;
              return (
                m.name.toLowerCase().includes(q) ||
                (m.username || '').toLowerCase().includes(q) ||
                m.contact.toLowerCase().includes(q) ||
                (m.email || '').toLowerCase().includes(q)
              );
            });

            if (filteredMembers.length === 0) {
              return (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  {members.length === 0
                    ? 'No registered members yet.'
                    : 'No members match your search.'}
                </div>
              );
            }

            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredMembers.map((member) => {
                  const memberOrders = orders.filter(
                    (o) => o.userId === member.id
                  );
                  const approvedOrders = memberOrders.filter(
                    (o) => o.status === 'Verified / Approved'
                  );
                  const paidInr = approvedOrders.reduce(
                    (sum, o) =>
                      sum +
                      convertPkrToInr(o.totalPkr, paymentSettings.pkrPerInrRate),
                    0
                  );
                  const refProfitGenerated = memberOrders.reduce(
                    (sum, o) =>
                      sum +
                      (o.referralCredited
                        ? Number(o.referralCommissionInr) || 0
                        : 0),
                    0
                  );
                  const invitedCount = members.filter(
                    (m) => m.referredByUserId === member.id
                  ).length;

                  return (
                    <div
                      key={member.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-violet-100 text-violet-800 font-display font-bold text-sm flex items-center justify-center shrink-0">
                          {member.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-display font-semibold text-sm text-slate-900 truncate">
                              {member.name}
                            </p>
                            {member.username && (
                              <span className="text-[11px] font-mono font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded-md px-1.5 py-0.5">
                                @{member.username}
                              </span>
                            )}
                            {member.referredByCode && (
                              <span className="text-[10px] font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-1.5 py-0.5">
                                Ref by @{member.referredByCode}
                              </span>
                            )}
                            {invitedCount > 0 && (
                              <span className="text-[10px] font-mono font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-md px-1.5 py-0.5">
                                Team: {invitedCount}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 truncate">
                            Contact: <span className="font-medium">{member.contact || '—'}</span>
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">
                            Joined {new Date(member.signedInAt).toLocaleDateString()}
                            {refProfitGenerated > 0
                              ? ` · Ref profit ₹${refProfitGenerated.toLocaleString('en-IN')}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 space-y-1 tabular-nums">
                        <span className="inline-block px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-mono font-semibold">
                          {memberOrders.length}{' '}
                          {memberOrders.length === 1 ? 'order' : 'orders'}
                        </span>
                        {approvedOrders.length > 0 && (
                          <p className="text-[11px] font-mono font-bold text-emerald-700">
                            ₹{paidInr.toLocaleString('en-IN')} paid
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 2: PRODUCTS */}
      {activeTab === 'products' && (
        <div>
          {editingProduct ? (
            <form
              onSubmit={handleSaveProductForm}
              className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="font-display font-bold text-lg text-slate-900">
                  {isCreatingNew ? 'Add New Product' : 'Edit Product'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Product Title
                  </label>
                  <input
                    type="text"
                    value={editingProduct.title}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        title: e.target.value,
                      })
                    }
                    placeholder="e.g. Wingo Analyzer Pro Edition"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Format
                  </label>
                  <select
                    value={editingProduct.format}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        format: e.target.value as ProductFormat,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  >
                    <option value="HTML">HTML</option>
                    <option value="APK">APK</option>
                    <option value="VIDEO">VIDEO</option>
                    <option value="PDF">Analysis PDF (Color Prediction PDF)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Brand Prefix
                  </label>
                  <input
                    type="text"
                    value={editingProduct.brandPrefix}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        brandPrefix: e.target.value,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Exact File Name
                  </label>
                  <input
                    type="text"
                    value={editingProduct.fileName}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        fileName: e.target.value,
                      })
                    }
                    placeholder="WINGO_ANALYZER_PRO.html"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Package Size
                  </label>
                  <input
                    type="text"
                    value={editingProduct.fileSize}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        fileSize: e.target.value,
                      })
                    }
                    placeholder="461 KB"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Short Subtitle / Note
                  </label>
                  <input
                    type="text"
                    value={editingProduct.subtitle}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        subtitle: e.target.value,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Delivery Label
                  </label>
                  <input
                    type="text"
                    value={editingProduct.deliveryNote}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        deliveryNote: e.target.value,
                      })
                    }
                    placeholder="Direct Verified"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Full Description
                </label>
                <textarea
                  rows={3}
                  value={editingProduct.description}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      description: e.target.value,
                    })
                  }
                  className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                />
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-4">
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingProduct.isFree}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        isFree: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="text-sm font-semibold text-slate-800">
                    This is a FREE Download item
                  </span>
                </label>

                {!editingProduct.isFree && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-emerald-700 mb-1">
                          Price (INR ₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={convertPkrToInr(
                            editingProduct.pricePkr,
                            paymentSettings.pkrPerInrRate
                          )}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const nextInr =
                              raw === '' ? 0 : Math.max(0, Number(raw) || 0);
                            const inrRate =
                              typeof paymentSettings.pkrPerInrRate === 'number' &&
                              paymentSettings.pkrPerInrRate > 0
                                ? paymentSettings.pkrPerInrRate
                                : DEFAULT_PKR_PER_INR;
                            const nextPkr = Math.round(nextInr * inrRate);
                            setEditingProduct({
                              ...editingProduct,
                              pricePkr: nextPkr,
                              priceUsdt: convertPkrToUsdt(
                                nextPkr,
                                paymentSettings.pkrPerUsdtRate
                              ),
                            });
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-emerald-200 bg-emerald-50/50 focus:bg-white text-sm font-mono font-semibold text-emerald-900 tabular-nums focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-violet-700 mb-1">
                          Price (USDT - Auto)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={editingProduct.priceUsdt}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              priceUsdt: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-violet-200 bg-violet-50/40 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Old Price (INR ₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={
                            editingProduct.originalPricePkr
                              ? convertPkrToInr(
                                  editingProduct.originalPricePkr,
                                  paymentSettings.pkrPerInrRate
                                )
                              : ''
                          }
                          onChange={(e) => {
                            const inrRate =
                              typeof paymentSettings.pkrPerInrRate === 'number' &&
                              paymentSettings.pkrPerInrRate > 0
                                ? paymentSettings.pkrPerInrRate
                                : DEFAULT_PKR_PER_INR;
                            const nextInr = Number(e.target.value);
                            setEditingProduct({
                              ...editingProduct,
                              originalPricePkr:
                                e.target.value && nextInr > 0
                                  ? Math.round(nextInr * inrRate)
                                  : undefined,
                            });
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Badge (e.g. 20% OFF)
                        </label>
                        <input
                          type="text"
                          value={editingProduct.discountBadge || ''}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              discountBadge: e.target.value,
                            })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Offer Tag
                        </label>
                        <input
                          type="text"
                          value={editingProduct.offerTag || ''}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              offerTag: e.target.value,
                            })
                          }
                          placeholder="Launch Offer"
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600 font-mono">
                      Auto-set prices: <strong className="text-violet-700">Rs {Math.round(editingProduct.pricePkr).toLocaleString('en-PK')} PKR</strong> (NayaPay) · <strong className="text-emerald-700">₹{convertPkrToInr(editingProduct.pricePkr, paymentSettings.pkrPerInrRate).toLocaleString('en-IN')} INR</strong> (PhonePe) · <strong>${editingProduct.priceUsdt} USDT</strong>
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Optional Note Box
                  </label>
                  <input
                    type="text"
                    value={editingProduct.noteBox || ''}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        noteBox: e.target.value,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Reseller / Bonus Info Banner
                  </label>
                  <input
                    type="text"
                    value={editingProduct.bonusNote || ''}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        bonusNote: e.target.value,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Protected Video / File Link (hidden until order is verified, then opens directly)
                </label>
                <input
                  type="text"
                  value={editingProduct.downloadUrl}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      downloadUrl: e.target.value,
                    })
                  }
                  placeholder="https://t.me/..., https://youtu.be/..., Google Drive, or direct MP4/APK link"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1.5">
                  <Video className="w-3.5 h-3.5 text-teal-700" />
                  <span>Demo Video Preview URL (Optional — shown on top of product)</span>
                </label>
                <input
                  type="text"
                  inputMode="url"
                  value={editingProduct.demoVideoUrl || ''}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      demoVideoUrl: e.target.value,
                    })
                  }
                  placeholder="https://youtu.be/..., Google Drive, Vimeo, Telegram, or MP4 link"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-teal-600 focus:outline-none text-sm font-mono"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Supports YouTube, Google Drive, Vimeo, Streamable, direct .mp4/.webm/.mov, and Telegram video links.
                </p>
                {editingProduct.demoVideoUrl?.trim() &&
                  (() => {
                    const preview = resolveDemoVideo(editingProduct.demoVideoUrl);
                    if (!preview) {
                      return (
                        <p className="mt-1.5 text-[11px] font-medium text-red-600">
                          Invalid link — paste a full URL like https://youtu.be/... or https://t.me/...
                        </p>
                      );
                    }
                    return (
                      <div className="mt-2 rounded-xl border border-teal-200 bg-teal-50/60 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-teal-800">
                          <span>
                            Member Preview: {preview.provider}{' '}
                            {preview.kind === 'external'
                              ? '(Watch Demo button)'
                              : '(Live video player)'}
                          </span>
                          <span className="font-mono text-[10px] text-emerald-700">
                            Ready to save
                          </span>
                        </div>
                        {preview.kind === 'iframe' ? (
                          <div className="relative aspect-video w-full max-w-sm overflow-hidden rounded-lg bg-slate-950 border border-slate-200">
                            <iframe
                              src={preview.src}
                              title="Admin demo video preview"
                              loading="lazy"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                              referrerPolicy="strict-origin-when-cross-origin"
                              className="w-full h-full border-0"
                            />
                          </div>
                        ) : preview.kind === 'video' ? (
                          <video
                            src={preview.src}
                            controls
                            preload="metadata"
                            playsInline
                            className="w-full max-w-sm aspect-video rounded-lg bg-slate-950 border border-slate-200 object-contain"
                          />
                        ) : (
                          <a
                            href={preview.openUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-cyan-200 px-3 py-1.5 text-xs font-semibold"
                          >
                            <Video className="w-3.5 h-3.5" />
                            <span>Test Open on {preview.provider}</span>
                          </a>
                        )}
                      </div>
                    );
                  })()}
              </div>

              <div className="rounded-xl border border-cyan-200 bg-cyan-50/50 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-cyan-950">
                    <Link2 className="w-3.5 h-3.5 text-cyan-700" />
                    <span>Real Live Predictor Demo URL (Opens in Demo Test Tab)</span>
                  </label>
                  {!editingProduct.demoPredictorUrl?.trim() &&
                    normalizeDemoPredictorUrl(editingProduct.downloadUrl) && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingProduct({
                            ...editingProduct,
                            demoPredictorUrl: editingProduct.downloadUrl,
                          })
                        }
                        className="min-h-[28px] px-2.5 rounded-lg bg-white border border-cyan-300 text-cyan-800 hover:bg-cyan-100 text-[11px] font-semibold"
                      >
                        Use Product Link
                      </button>
                    )}
                </div>
                <input
                  type="text"
                  inputMode="url"
                  value={editingProduct.demoPredictorUrl || ''}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      demoPredictorUrl: e.target.value,
                    })
                  }
                  placeholder="https://your-real-predictor-link.netlify.app/..."
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-cyan-200 bg-white focus:border-cyan-600 focus:outline-none text-xs sm:text-sm font-mono"
                />
                <p className="text-[11px] text-cyan-900/80 leading-snug">
                  Paste your real live HTML predictor URL (HTTPS) so visitors can test the <strong>actual predictor</strong> for 3 min / 4 wins inside the Demo Test tab before it auto-locks. For automatic win-counting inside your HTML file, call:{' '}
                  <code className="bg-white border border-cyan-200 px-1.5 py-0.5 rounded font-mono text-[10px]">
                    window.parent.postMessage(&#123; type: &apos;EXPERT_DEMO_WIN&apos; &#125;, &apos;*&apos;);
                  </code>
                </p>
                {editingProduct.demoPredictorUrl?.trim() &&
                  !normalizeDemoPredictorUrl(editingProduct.demoPredictorUrl) && (
                    <p className="text-[11px] font-semibold text-red-600">
                      Only full HTTPS links are allowed (example: https://your-predictor.netlify.app).
                    </p>
                  )}
              </div>

              {/* Optional Referral & Deposit-Gated Unlock Settings */}
              <div className="rounded-2xl bg-amber-50/75 border border-amber-200 p-3.5 sm:p-4 space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingProduct.depositGateEnabled)}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        depositGateEnabled: e.target.checked,
                        requiredDepositAmount:
                          editingProduct.requiredDepositAmount ||
                          DEFAULT_REQUIRED_DEPOSIT_AMOUNT,
                        depositInviteUrl:
                          editingProduct.depositInviteUrl ||
                          DEFAULT_DEPOSIT_INVITE_URL,
                        depositInviteCode:
                          editingProduct.depositInviteCode ||
                          DEFAULT_DEPOSIT_INVITE_CODE,
                      })
                    }
                    className="mt-0.5 w-4 h-4 rounded accent-amber-600 shrink-0"
                  />
                  <div>
                    <span className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5 text-amber-700" />
                      <span>Deposit-Gated Unlock (Invite Gate · Optional)</span>
                    </span>
                    <span className="block text-[11px] text-amber-900/80 mt-0.5">
                      Adds an &ldquo;Unlock / Buy via Invite&rdquo; option on this product without changing your existing price or buy rates.
                    </span>
                  </div>
                </label>

                {editingProduct.depositGateEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <label className="text-[11px] font-semibold text-amber-950 block mb-1">
                        Required Deposit Amount
                      </label>
                      <input
                        type="number"
                        min={1}
                        step="1"
                        value={
                          editingProduct.requiredDepositAmount ??
                          DEFAULT_REQUIRED_DEPOSIT_AMOUNT
                        }
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            requiredDepositAmount: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl border border-amber-200 bg-white focus:border-amber-600 focus:outline-none text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-amber-950 block mb-1">
                        Invite Code
                      </label>
                      <input
                        type="text"
                        value={
                          editingProduct.depositInviteCode ??
                          DEFAULT_DEPOSIT_INVITE_CODE
                        }
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            depositInviteCode: e.target.value,
                          })
                        }
                        placeholder={DEFAULT_DEPOSIT_INVITE_CODE}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-amber-200 bg-white focus:border-amber-600 focus:outline-none text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-amber-950 block mb-1">
                        Invite Registration URL (HTTPS)
                      </label>
                      <input
                        type="text"
                        inputMode="url"
                        value={
                          editingProduct.depositInviteUrl ??
                          DEFAULT_DEPOSIT_INVITE_URL
                        }
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            depositInviteUrl: e.target.value,
                          })
                        }
                        placeholder={DEFAULT_DEPOSIT_INVITE_URL}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-amber-200 bg-white focus:border-amber-600 focus:outline-none text-xs font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-800 block">
                      Product Slide Images (Upload from gallery or paste URL)
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Slide 1 is the main catalog cover. Add optional Slide 2 &amp; Slide 3 for the product gallery slider.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_IMAGES.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() =>
                          setEditingProduct({
                            ...editingProduct,
                            previewImage: preset.url,
                            thumbnails: [
                              preset.url,
                              editingProduct.thumbnails?.[1] || '',
                              editingProduct.thumbnails?.[2] || '',
                            ],
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-violet-50 text-[11px] font-medium text-slate-700 hover:text-violet-700"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  {[0, 1, 2].map((slideIdx) => {
                    const slideVal =
                      slideIdx === 0
                        ? editingProduct.thumbnails?.[0] ??
                          editingProduct.previewImage
                        : editingProduct.thumbnails?.[slideIdx] || '';
                    const isUploadedData = slideVal.startsWith('data:image/');

                    return (
                      <div
                        key={slideIdx}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 flex flex-col sm:flex-row gap-3 items-start sm:items-center"
                      >
                        <div className="w-24 h-18 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                          <ResilientImage
                            src={slideVal}
                            alt={`Slide ${slideIdx + 1}`}
                            format={editingProduct.format}
                            fillBackdrop
                          />
                        </div>

                        <div className="flex-1 w-full space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800">
                              {slideIdx === 0
                                ? 'Slide 1 (Main Cover Image)'
                                : `Slide ${slideIdx + 1} (Optional)`}
                            </span>

                            <div className="flex items-center gap-1.5">
                              <label className="min-h-[32px] px-3 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                                <ImageUp className="w-3.5 h-3.5" />
                                <span>
                                  {uploadingSlideIdx === slideIdx
                                    ? 'Uploading...'
                                    : 'Upload Image'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={uploadingSlideIdx !== null}
                                  onChange={(e) =>
                                    handleUploadSlideImage(slideIdx, e)
                                  }
                                  className="hidden"
                                />
                              </label>

                              {slideVal && slideIdx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextThumbs = [
                                      editingProduct.thumbnails?.[0] ||
                                        editingProduct.previewImage ||
                                        '',
                                      editingProduct.thumbnails?.[1] || '',
                                      editingProduct.thumbnails?.[2] || '',
                                    ];
                                    nextThumbs[slideIdx] = '';
                                    setEditingProduct({
                                      ...editingProduct,
                                      thumbnails: nextThumbs,
                                    });
                                  }}
                                  aria-label={`Remove Slide ${slideIdx + 1}`}
                                  className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-red-600 hover:border-red-200 inline-flex items-center gap-1"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {isUploadedData ? (
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2">
                              <span className="text-[11px] font-semibold text-emerald-700">
                                Gallery image ready — click &ldquo;Save to Cloud&rdquo; below.
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextThumbs = [
                                    editingProduct.thumbnails?.[0] ||
                                      editingProduct.previewImage ||
                                      '',
                                    editingProduct.thumbnails?.[1] || '',
                                    editingProduct.thumbnails?.[2] || '',
                                  ];
                                  nextThumbs[slideIdx] = '';
                                  setEditingProduct({
                                    ...editingProduct,
                                    previewImage:
                                      slideIdx === 0
                                        ? ''
                                        : editingProduct.previewImage,
                                    thumbnails: nextThumbs,
                                  });
                                }}
                                className="text-[11px] font-semibold text-slate-600 hover:text-red-600"
                              >
                                Clear
                              </button>
                            </div>
                          ) : (
                            <input
                              type="text"
                              value={slideVal}
                              onChange={(e) => {
                                const nextUrl = e.target.value;
                                const nextThumbs = [
                                  editingProduct.thumbnails?.[0] ||
                                    editingProduct.previewImage ||
                                    '',
                                  editingProduct.thumbnails?.[1] || '',
                                  editingProduct.thumbnails?.[2] || '',
                                ];
                                nextThumbs[slideIdx] = nextUrl;
                                setEditingProduct({
                                  ...editingProduct,
                                  previewImage:
                                    slideIdx === 0
                                      ? nextUrl
                                      : editingProduct.previewImage,
                                  thumbnails: nextThumbs,
                                });
                              }}
                              placeholder={
                                slideIdx === 0
                                  ? 'https://... (Google Drive, ImgBB, or upload above)'
                                  : 'Optional slide image URL or upload above'
                              }
                              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="min-h-[46px] px-5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[46px] px-6 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save to Cloud'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {products.length > 0 ? (
                  confirmClearAll ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleClearAll}
                        className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>
                          {saving ? 'Clearing...' : 'Confirm Delete All'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setConfirmClearAll(false)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="min-h-[44px] px-4 rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Clear All Products</span>
                    </button>
                  )
                ) : (
                  <div />
                )}

                <button
                  type="button"
                  onClick={startCreateProduct}
                  className="min-h-[44px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Product</span>
                </button>
              </div>

              {products.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
                  <p className="font-display font-semibold text-slate-800">
                    No products in your store right now
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    All starter items are removed and will not return. Click &ldquo;Add New Product&rdquo; above to add your own APK, Video, or Color Prediction PDF files.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {products.map((p) => (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 flex gap-3.5 items-center"
                    >
                      <div className="w-20 h-16 rounded-xl overflow-hidden bg-slate-50 border border-slate-100 shrink-0">
                        <ResilientImage
                          src={p.previewImage}
                          alt={p.title}
                          format={p.format}
                          className="w-full h-full object-contain"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-mono text-slate-500">
                          {formatProductTypeLabel(p.format)} · {p.fileSize} ·{' '}
                          {p.isFree
                            ? 'FREE'
                            : `₹${convertPkrToInr(
                                p.pricePkr,
                                paymentSettings.pkrPerInrRate
                              ).toLocaleString('en-IN')} INR · $${p.priceUsdt} USDT`}
                        </p>
                        <h3 className="font-display font-semibold text-sm text-slate-900 truncate">
                          {p.title}
                        </h3>
                        <p className="text-xs font-mono text-slate-500 truncate">
                          {p.fileName}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] font-mono text-slate-600 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Eye className="w-3 h-3 text-violet-600" />
                            {(productStats[p.id]?.views || 0).toLocaleString()} views
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3 text-sky-600" />
                            {(productStats[p.id]?.uniqueVisitors || 0).toLocaleString()} visitors
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MousePointerClick className="w-3 h-3 text-amber-600" />
                            {(productStats[p.id]?.clicks || 0).toLocaleString()} clicks
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <ShoppingCart className="w-3 h-3 text-emerald-600" />
                            {(productStats[p.id]?.buyClicks || 0).toLocaleString()} buy
                          </span>
                        </div>
                        {p.depositGateEnabled && (
                          <span className="inline-flex items-center gap-1 mt-1 mr-1.5 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-[10px] font-bold text-amber-800">
                            <Gift className="w-3 h-3" />
                            <span>
                              Invite Gate: {(p.requiredDepositAmount || DEFAULT_REQUIRED_DEPOSIT_AMOUNT).toLocaleString('en-US')}
                            </span>
                          </span>
                        )}
                        {!p.isFree &&
                          adminDeliverables[p.id] !== undefined &&
                          !normalizeDownloadUrl(adminDeliverables[p.id]) && (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
                              No direct link set yet
                            </span>
                          )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const url = buildProductShareUrl({
                              productId: p.id,
                              configuredSiteUrl: referralSettings.publicSiteUrl,
                            });
                            const ok = await copyTextReliable(url);
                            setCopiedProdLinkId(p.id);
                            onNotify(
                              ok
                                ? `Product link copied: ${url}`
                                : `Copy link: ${url}`
                            );
                            window.setTimeout(() => {
                              setCopiedProdLinkId((prev) =>
                                prev === p.id ? null : prev
                              );
                            }, 1800);
                          }}
                          aria-label={`Copy share link for ${p.title}`}
                          title="Copy direct product link"
                          className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                            copiedProdLinkId === p.id
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 text-slate-600 hover:bg-violet-50 hover:text-violet-700'
                          }`}
                        >
                          {copiedProdLinkId === p.id ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <Link2 className="w-4 h-4" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => startDuplicateProduct(p)}
                          aria-label={`Duplicate ${p.title}`}
                          title="Duplicate product"
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-violet-50 hover:text-violet-700"
                        >
                          <Copy className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => startEditProduct(p)}
                          aria-label={`Edit ${p.title}`}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>

                        {confirmDeleteProdId === p.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDeleteProd(p.id)}
                              className="min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
                            >
                              {saving ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setConfirmDeleteProdId(null)}
                              className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-medium hover:bg-slate-50"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProdId(p.id)}
                            aria-label={`Delete ${p.title}`}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STORE & SUPPORT */}
      {activeTab === 'store' && (
        <>
        <form
          onSubmit={handleSaveStoreForm}
          className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4 max-w-3xl"
        >
          <h2 className="font-display font-bold text-base text-slate-900">
            Store Branding, Live Offer & Support Details
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Store Name
              </label>
              <input
                type="text"
                value={storeDraft.storeName}
                onChange={(e) =>
                  setStoreDraft({ ...storeDraft, storeName: e.target.value })
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Local UI Passcode
              </label>
              <input
                type="text"
                value={storeDraft.adminPasscode}
                onChange={(e) =>
                  setStoreDraft({
                    ...storeDraft,
                    adminPasscode: e.target.value,
                  })
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Store Avatar / Logo Image URL
            </label>
            <input
              type="text"
              value={storeDraft.avatarUrl}
              onChange={(e) =>
                setStoreDraft({ ...storeDraft, avatarUrl: e.target.value })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
            />
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <label className="inline-flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={storeDraft.liveOfferEnabled}
                onChange={(e) =>
                  setStoreDraft({
                    ...storeDraft,
                    liveOfferEnabled: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-violet-700 rounded"
              />
              <span className="text-sm font-semibold text-slate-800">
                Show Live Offers Announcement Bar
              </span>
            </label>

            <input
              type="text"
              value={storeDraft.liveOfferText}
              onChange={(e) =>
                setStoreDraft({ ...storeDraft, liveOfferText: e.target.value })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white focus:border-violet-600 focus:outline-none text-sm"
            />

            <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Flash Sale Countdown End Time (Optional)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="datetime-local"
                  value={isoToLocalDatetimeInput(storeDraft.liveOfferEndsAt)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStoreDraft({
                      ...storeDraft,
                      liveOfferEndsAt: val ? new Date(val).toISOString() : '',
                    });
                  }}
                  className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white focus:border-teal-600 focus:outline-none text-xs font-mono"
                />
                {storeDraft.liveOfferEndsAt && (
                  <button
                    type="button"
                    onClick={() =>
                      setStoreDraft({ ...storeDraft, liveOfferEndsAt: '' })
                    }
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700"
                  >
                    Clear Timer
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                When set to a future date &amp; time, a live ticking countdown appears inside the black Live Offer bar and hides automatically once expired.
              </p>
            </div>

            <label className="pt-2 border-t border-slate-200/80 flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={storeDraft.activityTickerEnabled !== false}
                onChange={(e) =>
                  setStoreDraft({
                    ...storeDraft,
                    activityTickerEnabled: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-emerald-600 rounded"
              />
              <span className="text-sm font-semibold text-slate-800">
                Show Top Activity Bar (New Listings &amp; Verified Orders)
              </span>
            </label>
          </div>

          {/* Combo / Bundle Offer Settings */}
          <div className="rounded-xl bg-teal-50/50 border border-teal-200/80 p-4 space-y-3">
            <label className="inline-flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(storeDraft.bundleEnabled)}
                onChange={(e) =>
                  setStoreDraft({
                    ...storeDraft,
                    bundleEnabled: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-teal-700 rounded"
              />
              <span className="text-sm font-semibold text-slate-900">
                Enable Combo / Bundle Discount (Buy More, Save More)
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Minimum Paid Items (2–20)
                </label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={storeDraft.bundleMinItems ?? 2}
                  onChange={(e) =>
                    setStoreDraft({
                      ...storeDraft,
                      bundleMinItems: Math.min(
                        20,
                        Math.max(2, Math.round(Number(e.target.value) || 2))
                      ),
                    })
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white focus:border-teal-600 focus:outline-none text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bundle Discount % (1–90)
                </label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={storeDraft.bundleDiscountPercent ?? 15}
                  onChange={(e) =>
                    setStoreDraft({
                      ...storeDraft,
                      bundleDiscountPercent: Math.min(
                        90,
                        Math.max(0, Math.round(Number(e.target.value) || 0))
                      ),
                    })
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white focus:border-teal-600 focus:outline-none text-sm font-mono tabular-nums"
                />
              </div>
            </div>
            <p className="text-[11px] text-teal-800">
              Applies automatically in Cart &amp; Checkout when a buyer orders the minimum paid items together. If they also enter a promo code, the store automatically gives whichever single discount saves more.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Telegram Contact
              </label>
              <input
                type="text"
                value={storeDraft.supportTelegram}
                onChange={(e) =>
                  setStoreDraft({
                    ...storeDraft,
                    supportTelegram: e.target.value,
                  })
                }
                placeholder="@username or https://t.me/..."
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Customer Support Telegram
              </label>
              <input
                type="text"
                value={storeDraft.supportTelegramSupport}
                onChange={(e) =>
                  setStoreDraft({
                    ...storeDraft,
                    supportTelegramSupport: e.target.value,
                  })
                }
                placeholder="@WinGoProAdmin or https://t.me/..."
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[46px] px-6 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save to Cloud'}</span>
          </button>
        </form>

        {/* Promo / Discount Codes Manager */}
        <div className="mt-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4 max-w-3xl">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-violet-700" />
            <div>
              <h3 className="font-display font-bold text-base text-slate-900">
                Promo &amp; Discount Codes
              </h3>
              <p className="text-xs text-slate-500">
                Create secret discount codes buyers can apply during checkout (e.g. OFF20).
              </p>
            </div>
          </div>

          <form onSubmit={handleAddCoupon} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={couponCodeDraft}
              onChange={(e) => setCouponCodeDraft(e.target.value.toUpperCase())}
              placeholder="Code (e.g. OFF20)"
              className="sm:col-span-4 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono uppercase"
              required
            />
            <input
              type="number"
              min={1}
              max={90}
              value={couponPercentDraft}
              onChange={(e) => setCouponPercentDraft(e.target.value)}
              placeholder="% Off"
              className="sm:col-span-2 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
              required
            />
            <input
              type="number"
              min={0}
              value={couponMinInrDraft}
              onChange={(e) => setCouponMinInrDraft(e.target.value)}
              placeholder="Min ₹ INR"
              className="sm:col-span-3 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
            />
            <button
              type="submit"
              disabled={couponSaving}
              className="sm:col-span-3 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{couponSaving ? 'Saving...' : 'Save Code'}</span>
            </button>
          </form>

          {coupons.length === 0 ? (
            <p className="text-xs text-slate-500">No promo codes created yet.</p>
          ) : (
            <div className="space-y-2">
              {coupons.map((c) => (
                <div
                  key={c.code}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                      {c.code}
                    </span>
                    <span className="font-semibold text-emerald-700">
                      {c.percentOff}% OFF
                    </span>
                    <span className="text-slate-500 font-mono">
                      Min ₹{c.minOrderInr}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        c.active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {c.active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        saveCouponToFirestore({
                          ...c,
                          active: !c.active,
                          isNew: false,
                        }).then(() =>
                          onNotify(`${c.code} ${c.active ? 'paused' : 'activated'}.`)
                        )
                      }
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                    >
                      {c.active ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        deleteCouponFromFirestore(c.code).then(() =>
                          onNotify(`${c.code} deleted.`)
                        )
                      }
                      aria-label={`Delete coupon ${c.code}`}
                      className="min-w-[34px] min-h-[34px] rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        </>
      )}

      {/* TAB 4: PAYMENTS */}
      {activeTab === 'payments' && (
        <form
          onSubmit={handleSavePaymentForm}
          className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5 max-w-3xl"
        >
          <h2 className="font-display font-bold text-base text-slate-900">
            Update Payment Receiving Accounts & QR Codes
          </h2>
          <p className="text-xs text-slate-500 -mt-3">
            A scannable QR code is auto-generated from your NayaPay number / UPI ID / wallet address, or you can upload your own QR image.
          </p>

          {/* NayaPay Pakistan (PKR) */}
          <div className="pb-5 border-b border-slate-100 flex flex-col sm:flex-row gap-4 items-start">
            <div className="flex-1 w-full space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    NayaPay Account Name (PKR)
                  </label>
                  <input
                    type="text"
                    value={paymentDraft.nayapayTitle || ''}
                    onChange={(e) =>
                      setPaymentDraft({
                        ...paymentDraft,
                        nayapayTitle: e.target.value,
                      })
                    }
                    placeholder="e.g. Muhammad Asif"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    NayaPay Number / ID
                  </label>
                  <input
                    type="text"
                    value={paymentDraft.nayapayNumber || ''}
                    onChange={(e) =>
                      setPaymentDraft({
                        ...paymentDraft,
                        nayapayNumber: e.target.value,
                      })
                    }
                    placeholder="e.g. 0300-1234567"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                    required
                  />
                </div>
              </div>

              <p className="text-[11px] font-mono text-violet-800 bg-violet-50 border border-violet-200 rounded-lg px-2.5 py-1.5">
                Auto PKR preview: ₹1,000 INR = <strong>Rs {Math.round(1000 * (paymentDraft.pkrPerInrRate || DEFAULT_PKR_PER_INR)).toLocaleString('en-PK')} PKR</strong> on NayaPay checkout &amp; deposits.
              </p>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    NayaPay QR Code Image (Optional)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <label className="min-h-[34px] px-3 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <ImageUp className="w-3.5 h-3.5" />
                      <span>
                        {uploadingQrField === 'nayapayQrUrl'
                          ? 'Uploading QR...'
                          : 'Upload QR Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingQrField !== null}
                        onChange={(e) =>
                          handleUploadQrImage('nayapayQrUrl', 'NayaPay', e)
                        }
                        className="hidden"
                      />
                    </label>
                    {paymentDraft.nayapayQrUrl && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          handleResetQrField('nayapayQrUrl', 'NayaPay', '')
                        }
                        aria-label="Reset NayaPay QR to auto"
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-red-600 hover:border-red-200 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>
                {(paymentDraft.nayapayQrUrl?.startsWith('data:image/') ||
                  paymentDraft.nayapayQrUrl?.startsWith('qr:')) && (
                  <p className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    Manual NayaPay QR image saved — this exact QR appears on Checkout.
                  </p>
                )}
                <input
                  type="text"
                  value={
                    paymentDraft.nayapayQrUrl?.startsWith('data:image/') ||
                    paymentDraft.nayapayQrUrl?.startsWith('qr:')
                      ? ''
                      : paymentDraft.nayapayQrUrl || ''
                  }
                  onChange={(e) =>
                    setPaymentDraft({
                      ...paymentDraft,
                      nayapayQrUrl: e.target.value,
                    })
                  }
                  placeholder={
                    paymentDraft.nayapayQrUrl?.startsWith('data:image/') ||
                    paymentDraft.nayapayQrUrl?.startsWith('qr:')
                      ? 'Uploaded manual QR active (or paste image URL to replace)'
                      : 'Or paste https://... NayaPay QR image URL (optional)'
                  }
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
                />
              </div>
            </div>
            <PaymentQrBox
              customQrUrl={paymentDraft.nayapayQrUrl}
              qrValue={paymentDraft.nayapayNumber || 'NayaPay'}
              label="NayaPay · Pakistan"
              compact
            />
          </div>

          {/* PhonePe India (INR) */}
          <div className="pb-5 border-b border-slate-100 flex flex-col sm:flex-row gap-4 items-start">
            <div className="flex-1 w-full space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    PhonePe Title (INR)
                  </label>
                  <input
                    type="text"
                    value={paymentDraft.phonepeTitle || ''}
                    onChange={(e) =>
                      setPaymentDraft({
                        ...paymentDraft,
                        phonepeTitle: e.target.value,
                      })
                    }
                    placeholder="Rohit Pandit (PhonePe UPI)"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    INR Conversion Multiplier (Internal)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    max="100"
                    value={
                      paymentDraft.pkrPerInrRate ?? DEFAULT_PKR_PER_INR
                    }
                    onChange={(e) =>
                      setPaymentDraft({
                        ...paymentDraft,
                        pkrPerInrRate: e.target.value
                          ? Number(e.target.value)
                          : DEFAULT_PKR_PER_INR,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    PhonePe UPI ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={paymentDraft.phonepeUpiId || ''}
                    onChange={(e) =>
                      setPaymentDraft({
                        ...paymentDraft,
                        phonepeUpiId: e.target.value,
                      })
                    }
                    placeholder="name@ybl"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                  />
                </div>
              </div>

              <p className="text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                Auto-conversion: <strong>PhonePe</strong> charges in <strong>₹ INR</strong>, <strong>NayaPay</strong> automatically converts to <strong>Rs PKR</strong> (using the rate above), and <strong>USDT</strong> charges in <strong>$ USDT</strong>.
              </p>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    PhonePe QR Code Image
                  </label>
                  <div className="flex items-center gap-1.5">
                    <label className="min-h-[34px] px-3 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <ImageUp className="w-3.5 h-3.5" />
                      <span>
                        {uploadingQrField === 'phonepeQrUrl'
                          ? 'Uploading QR...'
                          : 'Upload QR Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingQrField !== null}
                        onChange={(e) =>
                          handleUploadQrImage('phonepeQrUrl', 'PhonePe', e)
                        }
                        className="hidden"
                      />
                    </label>
                    {paymentDraft.phonepeQrUrl !== DEFAULT_PHONEPE_QR_PATH && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          handleResetQrField(
                            'phonepeQrUrl',
                            'PhonePe',
                            DEFAULT_PHONEPE_QR_PATH
                          )
                        }
                        aria-label="Restore default PhonePe QR"
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-violet-700 hover:border-violet-200 inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Default QR</span>
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={
                    paymentDraft.phonepeQrUrl?.startsWith('data:image/') ||
                    paymentDraft.phonepeQrUrl?.startsWith('qr:')
                      ? ''
                      : paymentDraft.phonepeQrUrl || ''
                  }
                  onChange={(e) =>
                    setPaymentDraft({
                      ...paymentDraft,
                      phonepeQrUrl: e.target.value,
                    })
                  }
                  placeholder={
                    paymentDraft.phonepeQrUrl?.startsWith('data:image/') ||
                    paymentDraft.phonepeQrUrl?.startsWith('qr:')
                      ? 'Uploaded manual QR active (or paste image URL to replace)'
                      : 'Or paste https://... PhonePe QR image URL'
                  }
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
                />
              </div>
            </div>
            <PaymentQrBox
              customQrUrl={
                paymentDraft.phonepeQrUrl || DEFAULT_PHONEPE_QR_PATH
              }
              qrValue={paymentDraft.phonepeUpiId || '7256944037-3@ybl'}
              label="PhonePe · Indian"
              compact
            />
          </div>

          {/* USDT */}
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <div className="flex-1 w-full space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    USDT Wallet Address
                  </label>
                  <input
                    type="text"
                    value={paymentDraft.usdtAddress}
                    onChange={(e) =>
                      setPaymentDraft({
                        ...paymentDraft,
                        usdtAddress: e.target.value,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    USDT Network
                  </label>
                  <input
                    type="text"
                    value={paymentDraft.usdtNetwork}
                    onChange={(e) =>
                      setPaymentDraft({
                        ...paymentDraft,
                        usdtNetwork: e.target.value,
                      })
                    }
                    placeholder="TRC20 / BEP20"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    USDT Rate Multiplier (Internal)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="5000"
                    value={
                      paymentDraft.pkrPerUsdtRate ?? DEFAULT_PKR_PER_USDT
                    }
                    onChange={(e) =>
                      setPaymentDraft({
                        ...paymentDraft,
                        pkrPerUsdtRate: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                    required
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-600 font-mono">
                Auto-conversion preview: ₹1,000 INR ≈ $
                {convertPkrToUsdt(
                  1000 * (paymentDraft.pkrPerInrRate || DEFAULT_PKR_PER_INR),
                  paymentDraft.pkrPerUsdtRate
                )}{' '}
                USDT
              </p>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    USDT QR Code (Upload from gallery or paste URL)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <label className="min-h-[34px] px-3 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <ImageUp className="w-3.5 h-3.5" />
                      <span>
                        {uploadingQrField === 'usdtQrUrl'
                          ? 'Uploading QR...'
                          : 'Upload QR Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingQrField !== null}
                        onChange={(e) =>
                          handleUploadQrImage('usdtQrUrl', 'USDT', e)
                        }
                        className="hidden"
                      />
                    </label>
                    {paymentDraft.usdtQrUrl && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleResetQrField('usdtQrUrl', 'USDT')}
                        aria-label="Reset USDT QR to auto"
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-red-600 hover:border-red-200 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>
                {(paymentDraft.usdtQrUrl?.startsWith('data:image/') ||
                  paymentDraft.usdtQrUrl?.startsWith('qr:')) && (
                  <p className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    Manual USDT QR image saved — this exact QR appears on Checkout.
                  </p>
                )}
                <input
                  type="text"
                  value={
                    paymentDraft.usdtQrUrl?.startsWith('data:image/') ||
                    paymentDraft.usdtQrUrl?.startsWith('qr:')
                      ? ''
                      : paymentDraft.usdtQrUrl || ''
                  }
                  onChange={(e) =>
                    setPaymentDraft({
                      ...paymentDraft,
                      usdtQrUrl: e.target.value,
                    })
                  }
                  placeholder={
                    paymentDraft.usdtQrUrl?.startsWith('data:image/') ||
                    paymentDraft.usdtQrUrl?.startsWith('qr:')
                      ? 'Uploaded manual QR active (or paste image URL to replace)'
                      : 'Or paste https://... QR image URL (optional)'
                  }
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
                />
              </div>
            </div>
            <PaymentQrBox
              customQrUrl={paymentDraft.usdtQrUrl}
              qrValue={paymentDraft.usdtAddress}
              label="USDT · All World"
              compact
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[46px] px-6 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Payment Accounts'}</span>
          </button>
        </form>
      )}

      {/* TAB 5: BACKUP & RESET */}
      {activeTab === 'backup' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5 max-w-2xl">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              JSON Store Backup & Restore
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Export your complete store settings, payment accounts, products, and orders as a portable JSON file, or restore a backup directly to Cloud Firestore.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[46px] px-5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Export Store JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={saving}
              className="min-h-[46px] px-5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>Import Store JSON to Cloud</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>

          <div className="pt-4 border-t border-slate-200">
            <p className="text-xs text-slate-500 mb-3">
              Reset store settings, payment accounts, and starter catalog back to defaults in Cloud Firestore.
            </p>
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleResetDefaults}
                  className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                >
                  Yes, Reset Cloud Store
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[42px] px-4 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Default Store</span>
              </button>
            )}
          </div>
        </div>
      )}

      <PaymentScreenshotLightbox
        target={screenshotTarget}
        onClose={() => setScreenshotTarget(null)}
      />
    </section>
  );
}
