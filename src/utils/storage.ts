import {
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PHONEPE_QR_PATH,
  DEFAULT_PRODUCTS,
  DEFAULT_STORE_SETTINGS,
  LEGACY_PHONEPE_QR_PATHS,
  LEGACY_SUPPORT_TELEGRAM_HANDLES,
} from '../data/defaultStore';
import {
  AppView,
  CartItem,
  CategoryFilter,
  Order,
  PaymentMethod,
  PaymentSettings,
  Product,
  StoreDataBackup,
  StoreSettings,
  UserProfile,
} from '../types/store';

const KEYS = {
  STORE_SETTINGS: 'awe_store_settings_v1',
  PAYMENT_SETTINGS: 'awe_payment_settings_v1',
  PRODUCTS: 'awe_products_v1',
  ORDERS: 'awe_orders_v1',
  CART: 'awe_cart_v1',
  USER: 'awe_user_v1',
  ADMIN_UNLOCKED: 'awe_admin_unlocked_v1',
  NAV_STATE: 'awe_nav_state_v1',
  CHECKOUT_DRAFT: 'awe_checkout_draft_v1',
  ADMIN_TAB: 'awe_admin_tab_v1',
};

const NAV_STATE_TTL_MS = 12 * 60 * 60 * 1000;

export interface PersistedNavState {
  currentView: AppView;
  selectedProductId: string | null;
  checkoutMode: 'cart' | 'buyNow';
  buyNowProduct: Product | null;
  activeCategory: CategoryFilter;
  searchQuery: string;
  scrollY: number;
  updatedAt: number;
  fromDirectLink?: boolean;
}

export interface CheckoutDraft {
  paymentMethod: PaymentMethod;
  buyerName: string;
  buyerContact: string;
  transactionId: string;
}

export type AdminTabType =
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

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadStoreSettings(): StoreSettings {
  const loaded = safeParse<Partial<StoreSettings>>(
    localStorage.getItem(KEYS.STORE_SETTINGS),
    {}
  );
  const merged = { ...DEFAULT_STORE_SETTINGS, ...loaded };
  const rawSupport = String(merged.supportTelegramSupport ?? '').trim();
  const isLegacy =
    !rawSupport ||
    LEGACY_SUPPORT_TELEGRAM_HANDLES.includes(rawSupport.toLowerCase());
  return {
    ...merged,
    supportTelegramSupport: isLegacy
      ? DEFAULT_STORE_SETTINGS.supportTelegramSupport
      : rawSupport,
  };
}

export function saveStoreSettings(settings: StoreSettings): void {
  localStorage.setItem(KEYS.STORE_SETTINGS, JSON.stringify(settings));
}

export function loadPaymentSettings(): PaymentSettings {
  const loaded = safeParse<Partial<PaymentSettings>>(
    localStorage.getItem(KEYS.PAYMENT_SETTINGS),
    {}
  );
  const merged = { ...DEFAULT_PAYMENT_SETTINGS, ...loaded };
  const rawQr = String(merged.phonepeQrUrl ?? '').trim();
  const isLegacy = !rawQr || LEGACY_PHONEPE_QR_PATHS.includes(rawQr);
  return {
    ...merged,
    phonepeQrUrl: isLegacy ? DEFAULT_PHONEPE_QR_PATH : rawQr,
    phonepeUpiId:
      isLegacy &&
      (!String(merged.phonepeUpiId ?? '').trim() ||
        String(merged.phonepeUpiId ?? '').trim() === 'koderma72569440371@axl')
        ? DEFAULT_PAYMENT_SETTINGS.phonepeUpiId
        : merged.phonepeUpiId,
    phonepeTitle:
      isLegacy &&
      (!String(merged.phonepeTitle ?? '').trim() ||
        merged.phonepeTitle === 'PhonePe India (UPI)' ||
        merged.phonepeTitle === 'Basanti Devi (PhonePe UPI)')
        ? DEFAULT_PAYMENT_SETTINGS.phonepeTitle
        : merged.phonepeTitle,
  };
}

export function savePaymentSettings(settings: PaymentSettings): void {
  localStorage.setItem(KEYS.PAYMENT_SETTINGS, JSON.stringify(settings));
}

export function loadProducts(): Product[] {
  const loaded = safeParse<Product[] | null>(
    localStorage.getItem(KEYS.PRODUCTS),
    null
  );
  if (!loaded || !Array.isArray(loaded) || loaded.length === 0) {
    return DEFAULT_PRODUCTS;
  }
  return loaded;
}

export function saveProducts(products: Product[]): void {
  localStorage.setItem(KEYS.PRODUCTS, JSON.stringify(products));
}

export function loadOrders(): Order[] {
  return safeParse<Order[]>(localStorage.getItem(KEYS.ORDERS), []);
}

export function saveOrders(orders: Order[]): void {
  localStorage.setItem(KEYS.ORDERS, JSON.stringify(orders));
}

export function loadCart(): CartItem[] {
  return safeParse<CartItem[]>(localStorage.getItem(KEYS.CART), []);
}

export function saveCart(cart: CartItem[]): void {
  localStorage.setItem(KEYS.CART, JSON.stringify(cart));
}

export function loadUser(): UserProfile | null {
  return safeParse<UserProfile | null>(localStorage.getItem(KEYS.USER), null);
}

export function saveUser(user: UserProfile | null): void {
  if (!user) {
    localStorage.removeItem(KEYS.USER);
  } else {
    localStorage.setItem(KEYS.USER, JSON.stringify(user));
  }
}

export function loadAdminUnlocked(): boolean {
  return localStorage.getItem(KEYS.ADMIN_UNLOCKED) === 'true';
}

export function saveAdminUnlocked(unlocked: boolean): void {
  if (unlocked) {
    localStorage.setItem(KEYS.ADMIN_UNLOCKED, 'true');
  } else {
    localStorage.removeItem(KEYS.ADMIN_UNLOCKED);
  }
}

const VALID_VIEWS: AppView[] = [
  'catalog',
  'detail',
  'checkout',
  'orders',
  'wallet',
  'profile',
  'admin',
];

const VALID_CATEGORIES: CategoryFilter[] = [
  'All Files',
  'New Predictor',
  'HTML Hack',
  'Trick Videos',
  'Demo Test',
];

export function parseHashNavState(): {
  view?: AppView;
  productId?: string | null;
  isDirectProductLink?: boolean;
} {
  try {
    const result: {
      view?: AppView;
      productId?: string | null;
      isDirectProductLink?: boolean;
    } = {};

    // 1. Highest priority: explicit query params (?p=<id> or ?product=<id>) from shared product links
    const search = new URLSearchParams(window.location.search || '');
    const queryProd = (search.get('p') || search.get('product') || '').trim();
    if (queryProd) {
      result.productId = queryProd;
      result.view = 'detail';
      result.isDirectProductLink = true;
      return result;
    }

    // 2. Explicit path link (/product/<id>)
    const pathname = window.location.pathname || '';
    const prodMatch = pathname.match(/^\/product\/([^/]+)\/?$/);
    if (prodMatch && prodMatch[1]) {
      let decoded = prodMatch[1];
      try {
        decoded = decodeURIComponent(prodMatch[1]);
      } catch {
        // keep raw segment if malformed encoding
      }
      const cleanId = decoded.trim();
      if (cleanId) {
        result.productId = cleanId;
        result.view = 'detail';
        result.isDirectProductLink = true;
        return result;
      }
    }

    // 3. Hash navigation (#v=...&p=...)
    const hash = window.location.hash || '';
    if (hash.startsWith('#')) {
      const hashParams = new URLSearchParams(hash.slice(1));
      const v = hashParams.get('v') as AppView | null;
      const p = hashParams.get('p');
      if (v && VALID_VIEWS.includes(v)) {
        result.view = v;
      }
      if (p) {
        const cleanId = p.trim();
        if (cleanId) {
          result.productId = cleanId;
          if (v === 'detail') {
            result.isDirectProductLink = true;
          }
        }
      }
    }

    return result;
  } catch {
    return {};
  }
}

export function loadNavState(): PersistedNavState {
  const fallback: PersistedNavState = {
    currentView: 'catalog',
    selectedProductId: null,
    checkoutMode: 'cart',
    buyNowProduct: null,
    activeCategory: 'All Files',
    searchQuery: '',
    scrollY: 0,
    updatedAt: Date.now(),
  };

  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEYS.NAV_STATE);
  } catch {
    // ignore sessionStorage errors
  }
  if (!raw) {
    try {
      raw = localStorage.getItem(KEYS.NAV_STATE);
    } catch {
      // ignore localStorage errors
    }
  }

  const parsed = safeParse<Partial<PersistedNavState> | null>(raw, null);
  const hashState = parseHashNavState();

  const isFresh =
    parsed &&
    typeof parsed.updatedAt === 'number' &&
    Date.now() - parsed.updatedAt <= NAV_STATE_TTL_MS;

  const base = isFresh && parsed ? parsed : {};
  const candidateView = hashState.view || base.currentView;
  const currentView =
    candidateView && VALID_VIEWS.includes(candidateView)
      ? candidateView
      : fallback.currentView;

  const selectedProductId =
    hashState.productId ??
    (typeof base.selectedProductId === 'string' ? base.selectedProductId : null);

  const rawCat =
    (base.activeCategory as string | undefined) === 'Trick Video'
      ? 'Trick Videos'
      : (base.activeCategory as string | undefined) === 'APK Predictor'
      ? 'HTML Hack'
      : (base.activeCategory as string | undefined) === 'PDF Learning'
      ? 'All Files'
      : base.activeCategory;
  const activeCategory =
    rawCat && VALID_CATEGORIES.includes(rawCat)
      ? rawCat
      : fallback.activeCategory;

  return {
    currentView,
    selectedProductId,
    checkoutMode: base.checkoutMode === 'buyNow' ? 'buyNow' : 'cart',
    buyNowProduct: base.buyNowProduct || null,
    activeCategory,
    searchQuery: typeof base.searchQuery === 'string' ? base.searchQuery : '',
    scrollY:
      hashState.isDirectProductLink
        ? 0
        : typeof base.scrollY === 'number' && base.scrollY > 0
        ? base.scrollY
        : 0,
    updatedAt: Date.now(),
    fromDirectLink: Boolean(hashState.isDirectProductLink),
  };
}

export async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function saveNavState(state: Omit<PersistedNavState, 'updatedAt'>): void {
  const payload: PersistedNavState = {
    ...state,
    updatedAt: Date.now(),
  };
  try {
    const serialized = JSON.stringify(payload);
    try {
      sessionStorage.setItem(KEYS.NAV_STATE, serialized);
    } catch {
      // ignore quota error
    }
    try {
      localStorage.setItem(KEYS.NAV_STATE, serialized);
    } catch {
      // ignore quota error
    }
  } catch {
    // ignore serialization error
  }
}

export function buildNavHash(view: AppView, productId: string | null): string {
  if (view === 'catalog') return '';
  const params = new URLSearchParams();
  params.set('v', view);
  if ((view === 'detail' || view === 'checkout') && productId) {
    params.set('p', productId);
  }
  return `#${params.toString()}`;
}

export function loadCheckoutDraft(): Partial<CheckoutDraft> {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEYS.CHECKOUT_DRAFT);
  } catch {
    // ignore
  }
  if (!raw) {
    try {
      raw = localStorage.getItem(KEYS.CHECKOUT_DRAFT);
    } catch {
      // ignore
    }
  }
  return safeParse<Partial<CheckoutDraft>>(raw, {});
}

export function saveCheckoutDraft(draft: CheckoutDraft): void {
  try {
    const serialized = JSON.stringify(draft);
    try {
      sessionStorage.setItem(KEYS.CHECKOUT_DRAFT, serialized);
    } catch {
      // ignore
    }
    try {
      localStorage.setItem(KEYS.CHECKOUT_DRAFT, serialized);
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

export function clearCheckoutDraft(): void {
  try {
    sessionStorage.removeItem(KEYS.CHECKOUT_DRAFT);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(KEYS.CHECKOUT_DRAFT);
  } catch {
    // ignore
  }
}

const WISHLIST_KEY = 'awe_wishlist_v1';

export function loadWishlistIds(): string[] {
  try {
    const raw = localStorage.getItem(WISHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveWishlistIds(ids: string[]): void {
  try {
    localStorage.setItem(WISHLIST_KEY, JSON.stringify(Array.from(new Set(ids)).slice(0, 200)));
  } catch {
    // ignore storage errors
  }
}

const VALID_ADMIN_TABS: AdminTabType[] = [
  'orders',
  'wallet',
  'support',
  'telegram',
  'demos',
  'deposit_gate',
  'analytics',
  'members',
  'products',
  'store',
  'payments',
  'backup',
];

export function loadAdminTab(): AdminTabType {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEYS.ADMIN_TAB);
  } catch {
    // ignore
  }
  if (!raw) {
    try {
      raw = localStorage.getItem(KEYS.ADMIN_TAB);
    } catch {
      // ignore
    }
  }
  if (raw && VALID_ADMIN_TABS.includes(raw as AdminTabType)) {
    return raw as AdminTabType;
  }
  return 'orders';
}

export function saveAdminTab(tab: AdminTabType): void {
  try {
    sessionStorage.setItem(KEYS.ADMIN_TAB, tab);
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(KEYS.ADMIN_TAB, tab);
  } catch {
    // ignore
  }
}

const SEEN_PRODUCTS_KEY = 'awe_seen_products_v1';

export function markProductVisitedOnce(productId: string): boolean {
  const cleanId = (productId || '').trim();
  if (!cleanId) return false;
  try {
    const raw = localStorage.getItem(SEEN_PRODUCTS_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    const seen = Array.isArray(list) ? list : [];
    if (seen.includes(cleanId)) {
      return false;
    }
    const next = [...seen, cleanId].slice(-120);
    localStorage.setItem(SEEN_PRODUCTS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function buildBackupPayload(
  storeSettings: StoreSettings,
  paymentSettings: PaymentSettings,
  products: Product[],
  orders: Order[]
): StoreDataBackup {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    storeSettings,
    paymentSettings,
    products,
    orders,
  };
}

export function normalizeDownloadUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('#')) return '';
  if (/^(https?:\/\/|data:|blob:)/i.test(trimmed)) return trimmed;
  const embeddedMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (embeddedMatch?.[0]) {
    return embeddedMatch[0];
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return '';
}

export function extractUrlFromText(text: string | undefined): string {
  if (!text) return '';
  const match = text.match(/https?:\/\/[^\s"'<>]+/i);
  return match?.[0] ? match[0].trim() : '';
}

export function triggerFileDownload(
  fileName: string,
  downloadUrl: string,
  title: string
): void {
  const resolved = normalizeDownloadUrl(downloadUrl);
  // If an external URL (http/https/data/blob) is configured by the store owner, open/download it cleanly
  if (/^(https?:\/\/|data:|blob:)/i.test(resolved)) {
    const isLocalBlob = /^(data:|blob:)/i.test(resolved);
    const isDirectBinary = /\.(apk|zip|rar|7z|pdf|html|mp4|webm|mkv)(\?|$)/i.test(
      resolved
    );
    const a = document.createElement('a');
    a.href = resolved;
    if (isLocalBlob || isDirectBinary) {
      a.download = fileName;
    }
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }

  // Otherwise generate a clean verified package receipt/file so instant downloads always work offline
  const isHtml = fileName.toLowerCase().endsWith('.html');
  const content = isHtml
    ? `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #f6f7fb; color: #0f172a; padding: 24px; max-width: 680px; margin: 0 auto; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p { color: #475569; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p>Package file: <strong>${fileName}</strong></p>
    <p>Downloaded from Expert Store. Replace this file URL in Admin Mode with your hosted direct link anytime.</p>
  </div>
</body>
</html>`
    : `Expert Store — Verified Package\nProduct: ${title}\nFile: ${fileName}\nDownloaded: ${new Date().toLocaleString()}\n\nTip: Update the download URL in Admin Mode to link directly to your hosted APK, ZIP, or MP4 file.`;

  const blob = new Blob([content], {
    type: isHtml ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = isHtml ? fileName : `${fileName}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
