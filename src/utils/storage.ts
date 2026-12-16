import {
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PRODUCTS,
  DEFAULT_STORE_SETTINGS,
} from '../data/defaultStore';
import {
  CartItem,
  Order,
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
};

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
  return { ...DEFAULT_STORE_SETTINGS, ...loaded };
}

export function saveStoreSettings(settings: StoreSettings): void {
  localStorage.setItem(KEYS.STORE_SETTINGS, JSON.stringify(settings));
}

export function loadPaymentSettings(): PaymentSettings {
  const loaded = safeParse<Partial<PaymentSettings>>(
    localStorage.getItem(KEYS.PAYMENT_SETTINGS),
    {}
  );
  return { ...DEFAULT_PAYMENT_SETTINGS, ...loaded };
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

export function triggerFileDownload(
  fileName: string,
  downloadUrl: string,
  title: string
): void {
  // If an external URL (http/https/data/blob) is configured by the store owner, open/download it cleanly
  if (/^(https?:\/\/|data:|blob:)/i.test(downloadUrl)) {
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = fileName;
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
    <p>Downloaded from Asif Wingo Expert Store. Replace this file URL in Admin Mode with your hosted direct link anytime.</p>
  </div>
</body>
</html>`
    : `Asif Wingo Expert Store — Verified Package\nProduct: ${title}\nFile: ${fileName}\nDownloaded: ${new Date().toLocaleString()}\n\nTip: Update the download URL in Admin Mode to link directly to your hosted APK, ZIP, or MP4 file.`;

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
