import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PHONEPE_QR_PATH,
  DEFAULT_PRODUCTS,
  DEFAULT_STORE_SETTINGS,
  LEGACY_PHONEPE_QR_PATHS,
  LEGACY_SUPPORT_TELEGRAM_HANDLES,
} from '../data/defaultStore';
import { normalizeDemoVideoUrl } from '../utils/demoVideo';
import { normalizeDemoPredictorUrl } from './demoTestStore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  Coupon,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentSettings,
  Product,
  ProductStats,
  PublicActivity,
  ReferralCodeEntry,
  StoreSettings,
  UserProfile,
} from '../types/store';
import { normalizeDownloadUrl } from '../utils/storage';

const MEMBER_SESSION_KEY = 'awe_member_session_v2';
const GUEST_ID_KEY = 'awe_guest_id_v1';
const GUEST_ORDERS_KEY = 'awe_guest_orders_v1';
const RESERVED_USERNAMES = new Set([
  'admin',
  'owner',
  'superadmin',
  'root',
  'support',
  'system',
  'colourtradingofficial786',
]);

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_.]/g, '');
}

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(normalizeUsername(username));
}

export function isVaultUserId(uid: string | undefined | null): boolean {
  return Boolean(uid && /^v_[a-f0-9]{36}$/.test(uid));
}

export function isGuestUserId(uid: string | undefined | null): boolean {
  return Boolean(uid && /^g_[a-f0-9]{36}$/.test(uid));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteCount; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

// Pure-JS SHA-256 fallback only when crypto.subtle is unavailable
function sha256FallbackHex(input: string): string {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const w = new Uint32Array(64);
  for (let i = 0; i < paddedLen; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 =
        ((w[j - 15] >>> 7) | (w[j - 15] << 25)) ^
        ((w[j - 15] >>> 18) | (w[j - 15] << 14)) ^
        (w[j - 15] >>> 3);
      const s1 =
        ((w[j - 2] >>> 17) | (w[j - 2] << 15)) ^
        ((w[j - 2] >>> 19) | (w[j - 2] << 13)) ^
        (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let j = 0; j < 64; j++) {
      const S1 =
        ((e >>> 6) | (e << 26)) ^
        ((e >>> 11) | (e << 21)) ^
        ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 =
        ((a >>> 2) | (a << 30)) ^
        ((a >>> 13) | (a << 19)) ^
        ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H)
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

async function deriveVaultId(
  username: string,
  salt: string,
  password: string
): Promise<string> {
  const saltText = `awe_v2:${salt}:${username}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const enc = new TextEncoder();
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        enc.encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: enc.encode(saltText),
          iterations: 100000,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      const derivedHex = bytesToHex(new Uint8Array(bits));
      const digest = await crypto.subtle.digest(
        'SHA-256',
        enc.encode(`vault:${derivedHex}`)
      );
      return `v_${bytesToHex(new Uint8Array(digest)).slice(0, 36)}`;
    } catch {
      // fall through to deterministic SHA-256 fallback
    }
  }

  let acc = `${saltText}:${password}`;
  for (let i = 0; i < 2000; i++) {
    acc = sha256FallbackHex(`${acc}:${saltText}`);
  }
  return `v_${sha256FallbackHex(`vault:${acc}`).slice(0, 36)}`;
}

export function loadSavedMemberSession(): UserProfile | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(MEMBER_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
  if (!raw) {
    try {
      raw = sessionStorage.getItem(MEMBER_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as UserProfile;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      isVaultUserId(parsed.id) &&
      typeof parsed.name === 'string'
    ) {
      return parsed;
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

export function saveMemberSession(profile: UserProfile): void {
  try {
    const serialized = JSON.stringify(profile);
    try {
      localStorage.setItem(MEMBER_SESSION_KEY, serialized);
    } catch {
      // ignore quota error
    }
    try {
      sessionStorage.setItem(MEMBER_SESSION_KEY, serialized);
    } catch {
      // ignore quota error
    }
  } catch {
    // ignore serialization error
  }
}

export function clearMemberSession(): void {
  try {
    localStorage.removeItem(MEMBER_SESSION_KEY);
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(MEMBER_SESSION_KEY);
  } catch {
    // ignore
  }
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function mapOrderDoc(docId: string, d: Record<string, unknown>): Order {
  return {
    id: String(d.id || docId),
    userId: String(d.userId || ''),
    buyerName: String(d.buyerName || ''),
    buyerContact: String(d.buyerContact || ''),
    buyerEmail: d.buyerEmail ? String(d.buyerEmail) : undefined,
    buyerUsername: d.buyerUsername ? String(d.buyerUsername) : undefined,
    paymentMethod: d.paymentMethod as PaymentMethod,
    amountPaid: String(d.amountPaid || ''),
    transactionId: String(d.transactionId || ''),
    paymentScreenshotUrl:
      typeof d.paymentScreenshotUrl === 'string' &&
      d.paymentScreenshotUrl.startsWith('data:image/')
        ? d.paymentScreenshotUrl
        : undefined,
    totalPkr: Number(d.totalPkr || 0),
    totalUsdt: Number(d.totalUsdt || 0),
    couponCode: d.couponCode ? String(d.couponCode) : undefined,
    discountInr:
      typeof d.discountInr === 'number' ? d.discountInr : undefined,
    items: Array.isArray(d.items) ? (d.items as OrderItem[]) : [],
    status: d.status as OrderStatus,
    referredByCode: d.referredByCode ? String(d.referredByCode) : undefined,
    referredByUserId: d.referredByUserId ? String(d.referredByUserId) : undefined,
    referralCommissionInr:
      typeof d.referralCommissionInr === 'number'
        ? d.referralCommissionInr
        : undefined,
    referralCredited:
      typeof d.referralCredited === 'boolean' ? d.referralCredited : undefined,
    createdAt: timestampToIso(d.createdAt),
  };
}

export function subscribePublicStore(
  onSettings: (settings: StoreSettings, exists: boolean) => void,
  onPayments: (payments: PaymentSettings, exists: boolean) => void,
  onProducts: (products: Product[]) => void,
  onSyncError: (err: Error) => void
): () => void {
  const unsubSettings = onSnapshot(
    doc(db, 'store', 'settings'),
    (snap) => {
      if (!snap.exists()) {
        onSettings(DEFAULT_STORE_SETTINGS, false);
        return;
      }
      const d = snap.data();
      onSettings(
        {
          storeName: String(d.storeName || DEFAULT_STORE_SETTINGS.storeName),
          avatarUrl: String(d.avatarUrl ?? DEFAULT_STORE_SETTINGS.avatarUrl),
          liveOfferEnabled: Boolean(d.liveOfferEnabled),
          liveOfferText: String(d.liveOfferText ?? ''),
          liveOfferEndsAt:
            typeof d.liveOfferEndsAt === 'string' ? d.liveOfferEndsAt : '',
          bundleEnabled: Boolean(d.bundleEnabled),
          bundleMinItems:
            typeof d.bundleMinItems === 'number' && d.bundleMinItems >= 2
              ? Math.min(20, Math.round(d.bundleMinItems))
              : 2,
          bundleDiscountPercent:
            typeof d.bundleDiscountPercent === 'number' &&
            d.bundleDiscountPercent >= 0
              ? Math.min(90, d.bundleDiscountPercent)
              : 15,
          activityTickerEnabled:
            typeof d.activityTickerEnabled === 'boolean'
              ? d.activityTickerEnabled
              : true,
          supportPhone: String(
            d.supportPhone ?? DEFAULT_STORE_SETTINGS.supportPhone
          ),
          supportTelegram: String(
            d.supportTelegram ?? DEFAULT_STORE_SETTINGS.supportTelegram
          ),
          supportTelegramSupport: (() => {
            const raw = String(d.supportTelegramSupport ?? '').trim();
            if (
              !raw ||
              LEGACY_SUPPORT_TELEGRAM_HANDLES.includes(raw.toLowerCase())
            ) {
              return DEFAULT_STORE_SETTINGS.supportTelegramSupport;
            }
            return raw;
          })(),
          adminPasscode: DEFAULT_STORE_SETTINGS.adminPasscode,
        },
        true
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'store/settings');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );

  const unsubPayments = onSnapshot(
    doc(db, 'store', 'payments'),
    (snap) => {
      if (!snap.exists()) {
        onPayments(DEFAULT_PAYMENT_SETTINGS, false);
        return;
      }
      const d = snap.data();
      const rawPhonepeQr = String(d.phonepeQrUrl ?? '').trim();
      const usingLegacyOrEmptyQr =
        !rawPhonepeQr || LEGACY_PHONEPE_QR_PATHS.includes(rawPhonepeQr);
      const rawPhonepeTitle = String(d.phonepeTitle ?? '').trim();
      const rawPhonepeUpiId = String(d.phonepeUpiId ?? '').trim();
      onPayments(
        {
          nayapayTitle: String(
            d.nayapayTitle ||
              d.jazzCashTitle ||
              DEFAULT_PAYMENT_SETTINGS.nayapayTitle
          ),
          nayapayNumber: String(
            d.nayapayNumber ||
              d.jazzCashNumber ||
              DEFAULT_PAYMENT_SETTINGS.nayapayNumber
          ),
          nayapayQrUrl: String(d.nayapayQrUrl ?? ''),
          phonepeTitle:
            usingLegacyOrEmptyQr &&
            (!rawPhonepeTitle ||
              rawPhonepeTitle === 'PhonePe India (UPI)' ||
              rawPhonepeTitle === 'Basanti Devi (PhonePe UPI)')
              ? DEFAULT_PAYMENT_SETTINGS.phonepeTitle ||
                'Rohit Pandit (PhonePe UPI)'
              : rawPhonepeTitle ||
                DEFAULT_PAYMENT_SETTINGS.phonepeTitle ||
                'Rohit Pandit (PhonePe UPI)',
          phonepeUpiId:
            usingLegacyOrEmptyQr &&
            (!rawPhonepeUpiId || rawPhonepeUpiId === 'koderma72569440371@axl')
              ? DEFAULT_PAYMENT_SETTINGS.phonepeUpiId || ''
              : rawPhonepeUpiId,
          phonepeQrUrl: usingLegacyOrEmptyQr
            ? DEFAULT_PHONEPE_QR_PATH
            : rawPhonepeQr,
          pkrPerInrRate:
            typeof d.pkrPerInrRate === 'number' && d.pkrPerInrRate > 0
              ? d.pkrPerInrRate
              : DEFAULT_PAYMENT_SETTINGS.pkrPerInrRate,
          pkrPerUsdtRate:
            typeof d.pkrPerUsdtRate === 'number' && d.pkrPerUsdtRate > 0
              ? d.pkrPerUsdtRate
              : DEFAULT_PAYMENT_SETTINGS.pkrPerUsdtRate,
          usdtAddress: String(
            d.usdtAddress || DEFAULT_PAYMENT_SETTINGS.usdtAddress
          ),
          usdtNetwork: String(
            d.usdtNetwork || DEFAULT_PAYMENT_SETTINGS.usdtNetwork
          ),
          usdtQrUrl: String(d.usdtQrUrl ?? ''),
        },
        true
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'store/payments');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );

  const productsQuery = query(collection(db, 'products'), limit(50));
  const unsubProducts = onSnapshot(
    productsQuery,
    (snapshot) => {
      const list: Product[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          brandPrefix: String(d.brandPrefix || 'AWE'),
          format: d.format || 'HTML',
          fileSize: String(d.fileSize || ''),
          fileName: String(d.fileName || ''),
          title: String(d.title || ''),
          subtitle: String(d.subtitle || ''),
          description: String(d.description || ''),
          isFree: Boolean(d.isFree),
          pricePkr: Number(d.pricePkr || 0),
          originalPricePkr:
            typeof d.originalPricePkr === 'number'
              ? d.originalPricePkr
              : undefined,
          priceUsdt: Number(d.priceUsdt || 0),
          discountBadge: d.discountBadge ? String(d.discountBadge) : undefined,
          offerTag: d.offerTag ? String(d.offerTag) : undefined,
          deliveryNote: String(d.deliveryNote || 'Direct Verified'),
          noteBox: d.noteBox ? String(d.noteBox) : undefined,
          bonusNote: d.bonusNote ? String(d.bonusNote) : undefined,
          previewImage: String(d.previewImage || ''),
          thumbnails: Array.isArray(d.thumbnails)
            ? d.thumbnails.map(String)
            : [String(d.previewImage || '')],
          downloadUrl: Boolean(d.isFree)
            ? String(d.freeDownloadUrl || '')
            : '',
          demoVideoUrl:
            typeof d.demoVideoUrl === 'string' && d.demoVideoUrl.trim()
              ? d.demoVideoUrl.trim()
              : undefined,
          demoPredictorUrl:
            typeof d.demoPredictorUrl === 'string' && d.demoPredictorUrl.trim()
              ? d.demoPredictorUrl.trim()
              : undefined,
          depositGateEnabled: Boolean(d.depositGateEnabled),
          requiredDepositAmount:
            typeof d.requiredDepositAmount === 'number' && d.requiredDepositAmount >= 1
              ? d.requiredDepositAmount
              : undefined,
          depositInviteUrl:
            typeof d.depositInviteUrl === 'string' && d.depositInviteUrl.trim()
              ? d.depositInviteUrl.trim()
              : undefined,
          depositInviteCode:
            typeof d.depositInviteCode === 'string' && d.depositInviteCode.trim()
              ? d.depositInviteCode.trim()
              : undefined,
          createdAt: timestampToIso(d.createdAt),
        };
      });
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      onProducts(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'products');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );

  return () => {
    unsubSettings();
    unsubPayments();
    unsubProducts();
  };
}

export function subscribeOrders(
  uid: string,
  isAdminUser: boolean,
  onOrders: (orders: Order[]) => void,
  onSyncError: (err: Error) => void
): () => void {
  if (isVaultUserId(uid) && !isAdminUser) {
    return subscribeMemberOrders(uid, onOrders, onSyncError);
  }

  const ordersQuery = isAdminUser
    ? query(collection(db, 'orders'), limit(100))
    : query(collection(db, 'orders'), where('userId', '==', uid), limit(50));

  return onSnapshot(
    ordersQuery,
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) =>
        mapOrderDoc(docSnap.id, docSnap.data())
      );
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      onOrders(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );
}

export function subscribeMemberOrders(
  vaultId: string,
  onOrders: (orders: Order[]) => void,
  onSyncError: (err: Error) => void
): () => void {
  const orderUnsubs = new Map<string, () => void>();
  const ordersMap = new Map<string, Order>();

  const emitSorted = () => {
    const list = Array.from(ordersMap.values());
    list.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    onOrders(list);
  };

  const refsQuery = query(
    collection(db, 'users', vaultId, 'order_refs'),
    limit(50)
  );

  const unsubRefs = onSnapshot(
    refsQuery,
    (snapshot) => {
      const activeIds = new Set(
        snapshot.docs.map((d) => String(d.data().orderId || d.id))
      );

      for (const [id, unsub] of orderUnsubs.entries()) {
        if (!activeIds.has(id)) {
          unsub();
          orderUnsubs.delete(id);
          ordersMap.delete(id);
        }
      }

      if (activeIds.size === 0) {
        emitSorted();
        return;
      }

      for (const orderId of activeIds) {
        if (orderUnsubs.has(orderId)) continue;
        const unsubOrder = onSnapshot(
          doc(db, 'orders', orderId),
          (orderSnap) => {
            if (!orderSnap.exists()) {
              ordersMap.delete(orderId);
            } else {
              ordersMap.set(
                orderId,
                mapOrderDoc(orderSnap.id, orderSnap.data())
              );
            }
            emitSorted();
          },
          (err) => {
            // Silently ignore deleted/unavailable single order docs, report unexpected sync issues
            const msg = err instanceof Error ? err.message.toLowerCase() : '';
            if (msg.includes('unavailable') || msg.includes('offline')) {
              onSyncError(err);
            }
          }
        );
        orderUnsubs.set(orderId, unsubOrder);
      }
    },
    (error) => {
      try {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${vaultId}/order_refs`
        );
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );

  return () => {
    unsubRefs();
    for (const unsub of orderUnsubs.values()) {
      unsub();
    }
    orderUnsubs.clear();
  };
}

export function getOrCreateGuestId(): string {
  let existing = '';
  try {
    existing = localStorage.getItem(GUEST_ID_KEY) || '';
  } catch {
    // ignore storage errors
  }
  if (!isGuestUserId(existing)) {
    try {
      existing = sessionStorage.getItem(GUEST_ID_KEY) || '';
    } catch {
      // ignore storage errors
    }
  }
  if (isGuestUserId(existing)) return existing;

  const created = `g_${randomHex(18)}`;
  try {
    localStorage.setItem(GUEST_ID_KEY, created);
  } catch {
    // ignore storage errors
  }
  try {
    sessionStorage.setItem(GUEST_ID_KEY, created);
  } catch {
    // ignore storage errors
  }
  return created;
}

export function loadSavedGuestOrders(): Order[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(GUEST_ORDERS_KEY);
  } catch {
    // ignore storage errors
  }
  if (!raw) {
    try {
      raw = sessionStorage.getItem(GUEST_ORDERS_KEY);
    } catch {
      // ignore storage errors
    }
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Order[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((o) => o && typeof o.id === 'string' && Array.isArray(o.items))
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  } catch {
    return [];
  }
}

export function saveGuestOrdersLocally(orders: Order[]): void {
  const sorted = [...orders]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    .slice(0, 50);
  const serialized = JSON.stringify(sorted);
  try {
    localStorage.setItem(GUEST_ORDERS_KEY, serialized);
  } catch {
    // ignore storage errors
  }
  try {
    sessionStorage.setItem(GUEST_ORDERS_KEY, serialized);
  } catch {
    // ignore storage errors
  }
}

export function addGuestOrderLocally(order: Order): Order[] {
  const existing = loadSavedGuestOrders().filter((o) => o.id !== order.id);
  const next = [order, ...existing];
  saveGuestOrdersLocally(next);
  return next;
}

export function subscribeGuestOrders(
  orderIds: string[],
  onOrders: (orders: Order[]) => void,
  onSyncError: (err: Error) => void
): () => void {
  const cached = loadSavedGuestOrders();
  const ordersMap = new Map<string, Order>();
  cached.forEach((o) => ordersMap.set(o.id, o));

  const validIds = Array.from(
    new Set(
      orderIds.filter((id) => /^ORD-[0-9]{6}-[a-f0-9]{8}$/.test(id))
    )
  ).slice(0, 50);

  const emitSorted = () => {
    const list = Array.from(ordersMap.values()).sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    saveGuestOrdersLocally(list);
    onOrders(list);
  };

  if (validIds.length === 0) {
    return () => undefined;
  }

  const unsubs: Array<() => void> = [];
  for (const orderId of validIds) {
    const unsub = onSnapshot(
      doc(db, 'orders', orderId),
      (snap) => {
        if (!snap.exists()) {
          if (!snap.metadata.fromCache) {
            ordersMap.delete(orderId);
            emitSorted();
          }
          return;
        }
        ordersMap.set(orderId, mapOrderDoc(snap.id, snap.data()));
        emitSorted();
      },
      (err) => {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('unavailable') || msg.includes('offline')) {
          onSyncError(err);
        }
      }
    );
    unsubs.push(unsub);
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function fetchAdminDeliverables(): Promise<
  Record<string, string>
> {
  const path = 'product_deliverables';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    const map: Record<string, string> = {};
    snap.docs.forEach((d) => {
      const data = d.data();
      map[String(data.productId || d.id)] = String(data.downloadUrl || '');
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSingleProductDeliverable(
  productId: string
): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'product_deliverables', productId));
    if (snap.exists()) {
      return String(snap.data().downloadUrl || '');
    }
    return '';
  } catch {
    return '';
  }
}

export async function syncOrCreateUserProfile(
  fbUser: FirebaseUser
): Promise<UserProfile> {
  const path = `users/${fbUser.uid}`;
  try {
    await fbUser.getIdToken();
    const ref = doc(db, 'users', fbUser.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        id: String(d.uid || fbUser.uid),
        username:
          typeof d.username === 'string' && d.username.trim()
            ? d.username.trim()
            : undefined,
        name: String(d.name || fbUser.displayName || 'Owner'),
        contact: String(d.contact || fbUser.email || ''),
        email: String(d.email || fbUser.email || ''),
        authProvider: d.authProvider === 'password' ? 'password' : 'google',
        referredByCode:
          typeof d.referredByCode === 'string' && d.referredByCode.trim()
            ? d.referredByCode.trim()
            : undefined,
        referredByUserId:
          typeof d.referredByUserId === 'string' && d.referredByUserId.trim()
            ? d.referredByUserId.trim()
            : undefined,
        referredByName:
          typeof d.referredByName === 'string' && d.referredByName.trim()
            ? d.referredByName.trim()
            : undefined,
        signedInAt: timestampToIso(d.createdAt),
      };
    }

    const name = clampStr(fbUser.displayName || 'Store Owner', 100) || 'Store Owner';
    const email = clampStr(fbUser.email || '', 160);
    const contact = clampStr(email || name, 120);

    await setDoc(ref, {
      uid: fbUser.uid,
      name,
      contact,
      email,
      authProvider: 'google',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: fbUser.uid,
      name,
      contact,
      email,
      authProvider: 'google',
      signedInAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerMemberWithPassword(input: {
  username: string;
  name?: string;
  contact?: string;
  password: string;
  referral?: ReferralCodeEntry | null;
}): Promise<UserProfile> {
  const cleanUsername = normalizeUsername(input.username);
  if (cleanUsername.length < 3 || cleanUsername.length > 30) {
    throw new Error(
      'Username must be 3–30 characters using only letters, numbers, _ or .'
    );
  }
  if (isReservedUsername(cleanUsername)) {
    throw new Error('This username is reserved. Please choose another username.');
  }
  if (!input.password || input.password.length < 4) {
    throw new Error('Password must be at least 4 characters long.');
  }

  const handleRef = doc(db, 'member_handles', cleanUsername);
  const existingHandle = await getDoc(handleRef);
  if (existingHandle.exists()) {
    throw new Error(
      'This username is already registered. Switch to Sign In or pick another username.'
    );
  }

  const salt = randomHex(16);
  const vaultId = await deriveVaultId(cleanUsername, salt, input.password);
  const cleanName = clampStr(input.name, 100) || cleanUsername;
  const cleanContact = clampStr(input.contact, 120) || `@${cleanUsername}`;

  const rawRefCode = (input.referral?.code || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 42);
  const rawRefUid = clampStr(input.referral?.referrerUserId, 128);
  const rawRefName = clampStr(input.referral?.referrerName || rawRefCode, 60);
  const validRef =
    rawRefCode.length >= 3 && rawRefUid && rawRefUid !== vaultId
      ? {
          code: rawRefCode,
          referrerUserId: rawRefUid,
          referrerName: rawRefName || rawRefCode,
        }
      : null;

  const userPayload: Record<string, unknown> = {
    uid: vaultId,
    username: cleanUsername,
    name: cleanName,
    contact: cleanContact,
    email: '',
    authProvider: 'password',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (validRef) {
    userPayload.referredByCode = validRef.code;
    userPayload.referredByUserId = validRef.referrerUserId;
    userPayload.referredByName = validRef.referrerName;
  }

  const batch = writeBatch(db);
  batch.set(handleRef, {
    username: cleanUsername,
    salt,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', vaultId), userPayload);
  if (validRef) {
    batch.set(
      doc(db, 'users', validRef.referrerUserId, 'referrals', vaultId),
      {
        referredUserId: vaultId,
        referredUsername: cleanUsername,
        referredName: clampStr(cleanName, 60),
        referralCode: validRef.code,
        referrerUserId: validRef.referrerUserId,
        ordersCount: 0,
        totalOrderInr: 0,
        totalCommissionInr: 0,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }
    );
  }

  try {
    await batch.commit();
  } catch (error) {
    const raw = error instanceof Error ? error.message.toLowerCase() : '';
    if (raw.includes('already-exists') || raw.includes('permission-denied')) {
      throw new Error(
        'This username is already taken or invalid. Please choose another username.'
      );
    }
    throw error;
  }

  const profile: UserProfile = {
    id: vaultId,
    username: cleanUsername,
    name: cleanName,
    contact: cleanContact,
    email: '',
    authProvider: 'password',
    ...(validRef
      ? {
          referredByCode: validRef.code,
          referredByUserId: validRef.referrerUserId,
          referredByName: validRef.referrerName,
        }
      : {}),
    signedInAt: new Date().toISOString(),
  };
  saveMemberSession(profile);
  return profile;
}

export async function signInMemberWithPassword(
  username: string,
  password: string
): Promise<UserProfile> {
  const cleanUsername = normalizeUsername(username);
  if (cleanUsername.length < 3 || cleanUsername.length > 30) {
    throw new Error('Please enter a valid username.');
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }

  const handleSnap = await getDoc(doc(db, 'member_handles', cleanUsername));
  if (!handleSnap.exists()) {
    throw new Error('Incorrect username or password. Please check and try again.');
  }

  const salt = String(handleSnap.data().salt || '');
  if (!salt) {
    throw new Error('Account record is incomplete. Please contact support.');
  }

  const vaultId = await deriveVaultId(cleanUsername, salt, password);
  const userSnap = await getDoc(doc(db, 'users', vaultId));
  if (!userSnap.exists()) {
    throw new Error('Incorrect username or password. Please check and try again.');
  }

  const d = userSnap.data();
  const profile: UserProfile = {
    id: String(d.uid || vaultId),
    username: String(d.username || cleanUsername),
    name: String(d.name || cleanUsername),
    contact: String(d.contact || `@${cleanUsername}`),
    email: String(d.email || ''),
    authProvider: 'password',
    referredByCode:
      typeof d.referredByCode === 'string' && d.referredByCode.trim()
        ? d.referredByCode.trim()
        : undefined,
    referredByUserId:
      typeof d.referredByUserId === 'string' && d.referredByUserId.trim()
        ? d.referredByUserId.trim()
        : undefined,
    referredByName:
      typeof d.referredByName === 'string' && d.referredByName.trim()
        ? d.referredByName.trim()
        : undefined,
    signedInAt: timestampToIso(d.createdAt),
  };
  saveMemberSession(profile);
  return profile;
}

export async function refreshMemberProfile(
  vaultId: string
): Promise<UserProfile | null> {
  if (!isVaultUserId(vaultId)) return null;
  const snap = await getDoc(doc(db, 'users', vaultId));
  if (!snap.exists()) return null;
  const d = snap.data();
  const profile: UserProfile = {
    id: String(d.uid || vaultId),
    username: typeof d.username === 'string' ? d.username : undefined,
    name: String(d.name || 'Member'),
    contact: String(d.contact || ''),
    email: String(d.email || ''),
    authProvider: 'password',
    referredByCode:
      typeof d.referredByCode === 'string' && d.referredByCode.trim()
        ? d.referredByCode.trim()
        : undefined,
    referredByUserId:
      typeof d.referredByUserId === 'string' && d.referredByUserId.trim()
        ? d.referredByUserId.trim()
        : undefined,
    referredByName:
      typeof d.referredByName === 'string' && d.referredByName.trim()
        ? d.referredByName.trim()
        : undefined,
    signedInAt: timestampToIso(d.createdAt),
  };
  saveMemberSession(profile);
  return profile;
}

export function subscribeMembers(
  onMembers: (members: UserProfile[]) => void,
  onSyncError: (err: Error) => void
): () => void {
  const membersQuery = query(collection(db, 'users'), limit(200));
  return onSnapshot(
    membersQuery,
    (snapshot) => {
      const list: UserProfile[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const email = String(d.email || '');
        const username =
          typeof d.username === 'string' && d.username.trim()
            ? d.username.trim()
            : undefined;
        return {
          id: String(d.uid || docSnap.id),
          username,
          name: String(d.name || username || 'Member'),
          contact: String(d.contact || ''),
          email,
          authProvider: d.authProvider === 'password' ? 'password' : 'google',
          referredByCode:
            typeof d.referredByCode === 'string' && d.referredByCode.trim()
              ? d.referredByCode.trim()
              : undefined,
          referredByUserId:
            typeof d.referredByUserId === 'string' && d.referredByUserId.trim()
              ? d.referredByUserId.trim()
              : undefined,
          referredByName:
            typeof d.referredByName === 'string' && d.referredByName.trim()
              ? d.referredByName.trim()
              : undefined,
          signedInAt: timestampToIso(d.createdAt),
        };
      });
      list.sort(
        (a, b) =>
          new Date(b.signedInAt).getTime() - new Date(a.signedInAt).getTime()
      );
      onMembers(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );
}

export async function updateUserProfileInFirestore(
  uid: string,
  name: string,
  contact: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      name: clampStr(name, 100),
      contact: clampStr(contact, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveStoreSettingsToFirestore(
  settings: StoreSettings
): Promise<void> {
  const path = 'store/settings';
  try {
    await setDoc(doc(db, 'store', 'settings'), {
      storeName:
        clampStr(settings.storeName, 100) || DEFAULT_STORE_SETTINGS.storeName,
      avatarUrl: clampStr(settings.avatarUrl, 500),
      liveOfferEnabled: Boolean(settings.liveOfferEnabled),
      liveOfferText: clampStr(settings.liveOfferText, 300),
      liveOfferEndsAt: clampStr(settings.liveOfferEndsAt, 40),
      bundleEnabled: Boolean(settings.bundleEnabled),
      bundleMinItems: Math.min(
        20,
        Math.max(2, Math.round(Number(settings.bundleMinItems) || 2))
      ),
      bundleDiscountPercent: Math.min(
        90,
        Math.max(0, Math.round(Number(settings.bundleDiscountPercent) || 0))
      ),
      activityTickerEnabled:
        typeof settings.activityTickerEnabled === 'boolean'
          ? settings.activityTickerEnabled
          : true,
      supportPhone: clampStr(settings.supportPhone, 40),
      supportTelegram: clampStr(settings.supportTelegram, 60),
      supportTelegramSupport: clampStr(settings.supportTelegramSupport, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function savePaymentSettingsToFirestore(
  payments: PaymentSettings
): Promise<void> {
  const path = 'store/payments';
  try {
    const rate =
      typeof payments.pkrPerInrRate === 'number' &&
      payments.pkrPerInrRate > 0 &&
      payments.pkrPerInrRate <= 100
        ? payments.pkrPerInrRate
        : DEFAULT_PAYMENT_SETTINGS.pkrPerInrRate || 3.25;

    const usdtRate =
      typeof payments.pkrPerUsdtRate === 'number' &&
      payments.pkrPerUsdtRate > 0 &&
      payments.pkrPerUsdtRate <= 5000
        ? payments.pkrPerUsdtRate
        : DEFAULT_PAYMENT_SETTINGS.pkrPerUsdtRate || 278;

    await setDoc(doc(db, 'store', 'payments'), {
      nayapayTitle: clampStr(payments.nayapayTitle, 100),
      nayapayNumber: clampStr(payments.nayapayNumber, 40),
      nayapayQrUrl: clampStr(payments.nayapayQrUrl, 120000),
      phonepeTitle:
        clampStr(payments.phonepeTitle, 100) ||
        DEFAULT_PAYMENT_SETTINGS.phonepeTitle ||
        'PhonePe India (UPI)',
      phonepeUpiId: clampStr(payments.phonepeUpiId, 120),
      phonepeQrUrl: clampStr(payments.phonepeQrUrl, 120000),
      pkrPerInrRate: rate,
      pkrPerUsdtRate: usdtRate,
      usdtAddress: clampStr(payments.usdtAddress, 160),
      usdtNetwork: clampStr(payments.usdtNetwork, 60),
      usdtQrUrl: clampStr(payments.usdtQrUrl, 120000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProductToFirestore(
  product: Product,
  isNew: boolean
): Promise<void> {
  const path = `products/${product.id}`;
  try {
    const batch = writeBatch(db);
    const prodRef = doc(db, 'products', product.id);
    const delivRef = doc(db, 'product_deliverables', product.id);

    const existingSnap = isNew ? null : await getDoc(prodRef);
    const createdAtVal =
      existingSnap && existingSnap.exists()
        ? existingSnap.data().createdAt
        : serverTimestamp();

    const thumbs = (product.thumbnails || [product.previewImage])
      .map((t) => clampStr(t, 80000))
      .filter(Boolean)
      .slice(0, 3);
    if (thumbs.length === 0) {
      thumbs.push(clampStr(product.previewImage, 80000) || '');
    }

    const normalizedDownloadUrl =
      normalizeDownloadUrl(product.downloadUrl) ||
      clampStr(product.downloadUrl, 1000);

    const payload: Record<string, unknown> = {
      id: clampStr(product.id, 128),
      brandPrefix: clampStr(product.brandPrefix, 20) || 'AWE',
      format: product.format,
      fileSize: clampStr(product.fileSize, 40),
      fileName: clampStr(product.fileName, 120),
      title: clampStr(product.title, 140),
      subtitle: clampStr(product.subtitle, 240),
      description: clampStr(product.description, 2000),
      isFree: Boolean(product.isFree),
      pricePkr: product.isFree ? 0 : Math.max(0, Number(product.pricePkr) || 0),
      priceUsdt: product.isFree
        ? 0
        : Math.max(0, Number(product.priceUsdt) || 0),
      deliveryNote: clampStr(product.deliveryNote, 60) || 'Direct Verified',
      previewImage: clampStr(product.previewImage, 80000),
      thumbnails: thumbs,
      freeDownloadUrl: product.isFree
        ? clampStr(normalizedDownloadUrl, 1000)
        : '',
      createdAt: createdAtVal,
      updatedAt: serverTimestamp(),
    };

    if (!product.isFree && product.originalPricePkr) {
      payload.originalPricePkr = Math.max(0, Number(product.originalPricePkr));
    }
    if (product.discountBadge) {
      payload.discountBadge = clampStr(product.discountBadge, 40);
    }
    if (product.offerTag) {
      payload.offerTag = clampStr(product.offerTag, 60);
    }
    if (product.noteBox) {
      payload.noteBox = clampStr(product.noteBox, 500);
    }
    if (product.bonusNote) {
      payload.bonusNote = clampStr(product.bonusNote, 500);
    }
    const rawDemoVideo = normalizeDemoVideoUrl(product.demoVideoUrl);
    if (rawDemoVideo) {
      payload.demoVideoUrl = rawDemoVideo;
    }
    const rawDemoPredictor = normalizeDemoPredictorUrl(product.demoPredictorUrl);
    if (rawDemoPredictor) {
      payload.demoPredictorUrl = rawDemoPredictor;
    }
    payload.depositGateEnabled = Boolean(product.depositGateEnabled);
    if (
      typeof product.requiredDepositAmount === 'number' &&
      Number.isFinite(product.requiredDepositAmount) &&
      product.requiredDepositAmount >= 1
    ) {
      payload.requiredDepositAmount = Math.min(
        10000000,
        Math.round(product.requiredDepositAmount)
      );
    }
    const rawInviteUrl = (product.depositInviteUrl || '').trim();
    if (/^https:\/\//i.test(rawInviteUrl)) {
      payload.depositInviteUrl = clampStr(rawInviteUrl, 500);
    }
    const rawInviteCode = (product.depositInviteCode || '')
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '');
    if (rawInviteCode.length >= 3) {
      payload.depositInviteCode = rawInviteCode.slice(0, 40);
    }

    batch.set(prodRef, payload);
    batch.set(delivRef, {
      productId: clampStr(product.id, 128),
      downloadUrl: clampStr(normalizedDownloadUrl, 1000),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProductFromFirestore(
  productId: string
): Promise<void> {
  const path = `products/${productId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'products', productId));
    batch.delete(doc(db, 'product_deliverables', productId));
    batch.delete(doc(db, 'product_stats', productId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllProductsFromFirestore(
  storeSettings?: StoreSettings,
  paymentSettings?: PaymentSettings
): Promise<void> {
  const path = 'products';
  try {
    const [prodSnap, delivSnap, statsSnap] = await Promise.all([
      getDocs(query(collection(db, 'products'), limit(100))),
      getDocs(query(collection(db, 'product_deliverables'), limit(100))),
      getDocs(query(collection(db, 'product_stats'), limit(100))),
    ]);

    const batch = writeBatch(db);
    prodSnap.docs.forEach((d) => batch.delete(d.ref));
    delivSnap.docs.forEach((d) => batch.delete(d.ref));
    statsSnap.docs.forEach((d) => batch.delete(d.ref));

    if (storeSettings) {
      batch.set(doc(db, 'store', 'settings'), {
        storeName:
          clampStr(storeSettings.storeName, 100) ||
          DEFAULT_STORE_SETTINGS.storeName,
        avatarUrl: clampStr(storeSettings.avatarUrl, 500),
        liveOfferEnabled: Boolean(storeSettings.liveOfferEnabled),
        liveOfferText: clampStr(storeSettings.liveOfferText, 300),
        liveOfferEndsAt: clampStr(storeSettings.liveOfferEndsAt, 40),
        bundleEnabled: Boolean(storeSettings.bundleEnabled),
        bundleMinItems: Math.min(
          20,
          Math.max(2, Math.round(Number(storeSettings.bundleMinItems) || 2))
        ),
        bundleDiscountPercent: Math.min(
          90,
          Math.max(0, Math.round(Number(storeSettings.bundleDiscountPercent) || 0))
        ),
        activityTickerEnabled:
          typeof storeSettings.activityTickerEnabled === 'boolean'
            ? storeSettings.activityTickerEnabled
            : true,
        supportPhone: clampStr(storeSettings.supportPhone, 40),
        supportTelegram: clampStr(storeSettings.supportTelegram, 60),
        supportTelegramSupport: clampStr(
          storeSettings.supportTelegramSupport,
          60
        ),
        updatedAt: serverTimestamp(),
      });
    }
    if (paymentSettings) {
      const rate =
        typeof paymentSettings.pkrPerInrRate === 'number' &&
        paymentSettings.pkrPerInrRate > 0 &&
        paymentSettings.pkrPerInrRate <= 100
          ? paymentSettings.pkrPerInrRate
          : DEFAULT_PAYMENT_SETTINGS.pkrPerInrRate || 3.25;
      const usdtRate =
        typeof paymentSettings.pkrPerUsdtRate === 'number' &&
        paymentSettings.pkrPerUsdtRate > 0 &&
        paymentSettings.pkrPerUsdtRate <= 5000
          ? paymentSettings.pkrPerUsdtRate
          : DEFAULT_PAYMENT_SETTINGS.pkrPerUsdtRate || 278;
      batch.set(doc(db, 'store', 'payments'), {
        nayapayTitle: clampStr(paymentSettings.nayapayTitle, 100),
        nayapayNumber: clampStr(paymentSettings.nayapayNumber, 40),
        nayapayQrUrl: clampStr(paymentSettings.nayapayQrUrl, 120000),
        phonepeTitle:
          clampStr(paymentSettings.phonepeTitle, 100) ||
          DEFAULT_PAYMENT_SETTINGS.phonepeTitle ||
          'PhonePe India (UPI)',
        phonepeUpiId: clampStr(paymentSettings.phonepeUpiId, 120),
        phonepeQrUrl: clampStr(paymentSettings.phonepeQrUrl, 120000),
        pkrPerInrRate: rate,
        pkrPerUsdtRate: usdtRate,
        usdtAddress: clampStr(paymentSettings.usdtAddress, 160),
        usdtNetwork: clampStr(paymentSettings.usdtNetwork, 60),
        usdtQrUrl: clampStr(paymentSettings.usdtQrUrl, 120000),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createOrderInFirestore(
  uid: string,
  payload: {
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
    referredByCode?: string;
    referredByUserId?: string;
  }
): Promise<string> {
  const isVault = isVaultUserId(uid);
  const isGuest = isGuestUserId(uid);
  const sixDigit = Math.floor(100000 + Math.random() * 900000);
  const orderId =
    isVault || isGuest ? `ORD-${sixDigit}-${randomHex(4)}` : `ORD-${sixDigit}`;
  const path = `orders/${orderId}`;

  try {
    const sanitizedItems = payload.items.slice(0, 20).map((item) => ({
      productId: clampStr(item.productId, 128),
      title: clampStr(item.title, 140),
      fileName: clampStr(item.fileName, 120),
      format: item.format,
      fileSize: clampStr(item.fileSize, 40),
      pricePkr: Math.max(0, Number(item.pricePkr) || 0),
      priceUsdt: Math.max(0, Number(item.priceUsdt) || 0),
      quantity: Math.max(1, Number(item.quantity) || 1),
      downloadUrl: '',
    }));

    const batch = writeBatch(db);
    const orderDoc: Record<string, unknown> = {
      id: orderId,
      userId: uid,
      buyerName: clampStr(payload.buyerName, 100),
      buyerContact: clampStr(payload.buyerContact, 120),
      paymentMethod: payload.paymentMethod,
      amountPaid: clampStr(payload.amountPaid, 60),
      transactionId: clampStr(payload.transactionId, 120),
      totalPkr: Math.max(0, Number(payload.totalPkr) || 0),
      totalUsdt: Math.max(0, Number(payload.totalUsdt) || 0),
      items: sanitizedItems,
      status: 'Pending Verification',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const cleanEmail = clampStr(payload.buyerEmail, 160);
    const cleanUsername = clampStr(payload.buyerUsername, 40);
    if (cleanEmail) orderDoc.buyerEmail = cleanEmail;
    if (cleanUsername) orderDoc.buyerUsername = cleanUsername;
    const cleanCoupon = normalizeCouponCode(payload.couponCode || '');
    if (cleanCoupon && cleanCoupon.length >= 3) {
      orderDoc.couponCode = cleanCoupon;
      orderDoc.discountInr = Math.max(0, Math.round(Number(payload.discountInr) || 0));
    }
    const rawProof = (payload.paymentScreenshotUrl || '').trim();
    if (
      rawProof &&
      rawProof.length <= 140000 &&
      /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(rawProof)
    ) {
      orderDoc.paymentScreenshotUrl = rawProof;
    }
    const cleanRefCode = clampStr(payload.referredByCode, 42).toLowerCase();
    const cleanRefUid = clampStr(payload.referredByUserId, 128);
    if (cleanRefCode && cleanRefUid && cleanRefUid !== uid) {
      orderDoc.referredByCode = cleanRefCode;
      orderDoc.referredByUserId = cleanRefUid;
    }
    batch.set(doc(db, 'orders', orderId), orderDoc);

    if (isVault) {
      batch.set(doc(db, 'users', uid, 'order_refs', orderId), {
        orderId,
        userId: uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderStatusInFirestore(
  order: Order,
  nextStatus: OrderStatus,
  deliverablesMap: Record<string, string>,
  productsCatalog: Product[] = []
): Promise<void> {
  const path = `orders/${order.id}`;
  try {
    const nextItems = await Promise.all(
      order.items.map(async (item) => {
        if (nextStatus === 'Pending Verification') {
          return { ...item, downloadUrl: '' };
        }
        let url = '';
        try {
          const delivSnap = await getDoc(
            doc(db, 'product_deliverables', item.productId)
          );
          if (delivSnap.exists()) {
            url = normalizeDownloadUrl(String(delivSnap.data().downloadUrl || ''));
          }
        } catch {
          // fallback to deliverablesMap below
        }
        if (!url) {
          url = normalizeDownloadUrl(deliverablesMap[item.productId]);
        }
        if (!url) {
          try {
            const prodSnap = await getDoc(doc(db, 'products', item.productId));
            if (prodSnap.exists()) {
              const pd = prodSnap.data();
              url =
                normalizeDownloadUrl(String(pd.freeDownloadUrl || '')) ||
                normalizeDownloadUrl(String(pd.noteBox || '')) ||
                normalizeDownloadUrl(String(pd.description || ''));
            }
          } catch {
            // ignore
          }
        }
        if (!url && productsCatalog.length > 0) {
          const matchedProd = productsCatalog.find(
            (p) =>
              p.id === item.productId ||
              (item.fileName &&
                p.fileName.toLowerCase() === item.fileName.toLowerCase()) ||
              (item.title &&
                p.title.toLowerCase() === item.title.toLowerCase())
          );
          if (matchedProd) {
            url =
              normalizeDownloadUrl(deliverablesMap[matchedProd.id]) ||
              normalizeDownloadUrl(matchedProd.downloadUrl) ||
              normalizeDownloadUrl(matchedProd.noteBox) ||
              normalizeDownloadUrl(matchedProd.description);
            if (!url) {
              try {
                const altDelivSnap = await getDoc(
                  doc(db, 'product_deliverables', matchedProd.id)
                );
                if (altDelivSnap.exists()) {
                  url = normalizeDownloadUrl(
                    String(altDelivSnap.data().downloadUrl || '')
                  );
                }
              } catch {
                // ignore
              }
            }
          }
        }
        if (!url) {
          url = normalizeDownloadUrl(item.downloadUrl);
        }
        return { ...item, downloadUrl: url };
      })
    );

    await updateDoc(doc(db, 'orders', order.id), {
      status: nextStatus,
      items: nextItems,
      updatedAt: serverTimestamp(),
    });

    // Publish or remove non-PII public verified-order activity entry (strictly admin-only)
    try {
      const activityRef = doc(db, 'public_activity', order.id);
      if (nextStatus === 'Verified / Approved' && order.items[0]) {
        const firstItem = order.items[0];
        const safeFormat = ['HTML', 'APK', 'VIDEO', 'PDF', 'TOOL'].includes(
          firstItem.format
        )
          ? firstItem.format
          : 'TOOL';
        const safeProdId = String(firstItem.productId || '')
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 128);
        const safeTitle = String(firstItem.title || '').trim().slice(0, 140);
        if (safeProdId && safeTitle) {
          await setDoc(activityRef, {
            id: order.id,
            kind: 'verified_order',
            productId: safeProdId,
            productTitle: safeTitle,
            format: safeFormat,
            createdAt: serverTimestamp(),
          });
        }
      } else {
        const { deleteDoc } = await import('firebase/firestore');
        await deleteDoc(activityRef);
      }
    } catch {
      // Non-blocking: never fail order approval if optional public feed update fails
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribePublicActivity(
  onItems: (items: PublicActivity[]) => void
): () => void {
  const q = query(
    collection(db, 'public_activity'),
    orderBy('createdAt', 'desc'),
    limit(8)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: PublicActivity[] = snap.docs
        .map((d) => {
          const data = d.data();
          const createdAt =
            data.createdAt instanceof Timestamp
              ? data.createdAt.toDate().toISOString()
              : typeof data.createdAt === 'string'
              ? data.createdAt
              : new Date().toISOString();
          return {
            id: String(data.id || d.id),
            kind:
              data.kind === 'new_listing' ? 'new_listing' : 'verified_order',
            productId: String(data.productId || ''),
            productTitle: String(data.productTitle || ''),
            format: (['HTML', 'APK', 'VIDEO', 'PDF', 'TOOL'].includes(
              data.format
            )
              ? data.format
              : 'TOOL') as PublicActivity['format'],
            createdAt,
          } satisfies PublicActivity;
        })
        .filter((item) => Boolean(item.productId && item.productTitle));
      onItems(list);
    },
    () => {
      onItems([]);
    }
  );
}

export async function deleteOrderFromFirestore(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    const { deleteDoc } = await import('firebase/firestore');
    await deleteDoc(doc(db, 'orders', orderId));
    try {
      await deleteDoc(doc(db, 'public_activity', orderId));
    } catch {
      // Ignore if activity doc didn't exist
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function lookupOrderById(rawOrderId: string): Promise<Order | null> {
  const cleanId = (rawOrderId || '').trim().toUpperCase().replace(/^ORD-/, 'ORD-');
  const exactId = (rawOrderId || '').trim();
  const candidate = /^ORD-\d{6}-[a-f0-9]{8}$/.test(exactId)
    ? exactId
    : /^ORD-\d{6}-[A-F0-9]{8}$/.test(cleanId)
    ? `ORD-${cleanId.slice(4, 10)}-${cleanId.slice(11).toLowerCase()}`
    : exactId;
  if (!/^ORD-\d{6}(-[a-f0-9]{8})?$/.test(candidate)) {
    return null;
  }
  try {
    const snap = await getDoc(doc(db, 'orders', candidate));
    if (!snap.exists()) return null;
    return mapOrderDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export function normalizeCouponCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

function mapCouponDoc(docId: string, d: Record<string, unknown>): Coupon {
  return {
    code: normalizeCouponCode(String(d.code || docId)),
    percentOff: Math.min(90, Math.max(1, Number(d.percentOff) || 0)),
    minOrderInr: Math.max(0, Number(d.minOrderInr) || 0),
    active: Boolean(d.active),
    note: d.note ? String(d.note) : undefined,
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export async function lookupCouponByCode(rawCode: string): Promise<Coupon | null> {
  const code = normalizeCouponCode(rawCode);
  if (code.length < 3) return null;
  try {
    const snap = await getDoc(doc(db, 'coupons', code));
    if (!snap.exists()) return null;
    return mapCouponDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export function subscribeCoupons(
  onCoupons: (coupons: Coupon[]) => void
): () => void {
  const q = query(collection(db, 'coupons'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onCoupons(
        snap.docs.map((d) => mapCouponDoc(d.id, d.data() as Record<string, unknown>))
      );
    },
    () => {
      onCoupons([]);
    }
  );
}

export async function saveCouponToFirestore(input: {
  code: string;
  percentOff: number;
  minOrderInr: number;
  active: boolean;
  note?: string;
  isNew: boolean;
}): Promise<void> {
  const code = normalizeCouponCode(input.code);
  if (code.length < 3) {
    throw new Error('Coupon code must be at least 3 characters (letters, numbers, - or _).');
  }
  const path = `coupons/${code}`;
  try {
    const ref = doc(db, 'coupons', code);
    const payload: Record<string, unknown> = {
      code,
      percentOff: Math.min(90, Math.max(1, Math.round(Number(input.percentOff) || 10))),
      minOrderInr: Math.min(100000, Math.max(0, Math.round(Number(input.minOrderInr) || 0))),
      active: Boolean(input.active),
      updatedAt: serverTimestamp(),
    };
    const cleanNote = clampStr(input.note, 160);
    if (cleanNote) payload.note = cleanNote;
    if (input.isNew) {
      payload.createdAt = serverTimestamp();
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCouponFromFirestore(code: string): Promise<void> {
  const cleanCode = normalizeCouponCode(code);
  if (!cleanCode) return;
  const path = `coupons/${cleanCode}`;
  try {
    const { deleteDoc } = await import('firebase/firestore');
    await deleteDoc(doc(db, 'coupons', cleanCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultStoreToFirestore(
  storeSettings: StoreSettings,
  paymentSettings: PaymentSettings,
  productsToSeed: Product[] = DEFAULT_PRODUCTS,
  replaceExistingProducts = false
): Promise<void> {
  const path = 'store/settings';
  try {
    const batch = writeBatch(db);

    if (replaceExistingProducts) {
      const [prodSnap, delivSnap] = await Promise.all([
        getDocs(query(collection(db, 'products'), limit(100))),
        getDocs(query(collection(db, 'product_deliverables'), limit(100))),
      ]);
      const nextIds = new Set(productsToSeed.slice(0, 25).map((p) => p.id));
      prodSnap.docs.forEach((d) => {
        if (!nextIds.has(d.id)) batch.delete(d.ref);
      });
      delivSnap.docs.forEach((d) => {
        if (!nextIds.has(d.id)) batch.delete(d.ref);
      });
    }

    batch.set(doc(db, 'store', 'settings'), {
      storeName:
        clampStr(storeSettings.storeName, 100) ||
        DEFAULT_STORE_SETTINGS.storeName,
      avatarUrl: clampStr(storeSettings.avatarUrl, 500),
      liveOfferEnabled: Boolean(storeSettings.liveOfferEnabled),
      liveOfferText: clampStr(storeSettings.liveOfferText, 300),
      liveOfferEndsAt: clampStr(storeSettings.liveOfferEndsAt, 40),
      bundleEnabled: Boolean(storeSettings.bundleEnabled),
      bundleMinItems: Math.min(
        20,
        Math.max(2, Math.round(Number(storeSettings.bundleMinItems) || 2))
      ),
      bundleDiscountPercent: Math.min(
        90,
        Math.max(0, Math.round(Number(storeSettings.bundleDiscountPercent) || 0))
      ),
      activityTickerEnabled:
        typeof storeSettings.activityTickerEnabled === 'boolean'
          ? storeSettings.activityTickerEnabled
          : true,
      supportPhone: clampStr(storeSettings.supportPhone, 40),
      supportTelegram: clampStr(storeSettings.supportTelegram, 60),
      supportTelegramSupport: clampStr(
        storeSettings.supportTelegramSupport,
        60
      ),
      updatedAt: serverTimestamp(),
    });

    const seedRate =
      typeof paymentSettings.pkrPerInrRate === 'number' &&
      paymentSettings.pkrPerInrRate > 0 &&
      paymentSettings.pkrPerInrRate <= 100
        ? paymentSettings.pkrPerInrRate
        : DEFAULT_PAYMENT_SETTINGS.pkrPerInrRate || 3.25;

    const seedUsdtRate =
      typeof paymentSettings.pkrPerUsdtRate === 'number' &&
      paymentSettings.pkrPerUsdtRate > 0 &&
      paymentSettings.pkrPerUsdtRate <= 5000
        ? paymentSettings.pkrPerUsdtRate
        : DEFAULT_PAYMENT_SETTINGS.pkrPerUsdtRate || 278;

    batch.set(doc(db, 'store', 'payments'), {
      nayapayTitle: clampStr(paymentSettings.nayapayTitle, 100),
      nayapayNumber: clampStr(paymentSettings.nayapayNumber, 40),
      nayapayQrUrl: clampStr(paymentSettings.nayapayQrUrl, 120000),
      phonepeTitle:
        clampStr(paymentSettings.phonepeTitle, 100) ||
        DEFAULT_PAYMENT_SETTINGS.phonepeTitle ||
        'PhonePe India (UPI)',
      phonepeUpiId: clampStr(paymentSettings.phonepeUpiId, 120),
      phonepeQrUrl: clampStr(paymentSettings.phonepeQrUrl, 120000),
      pkrPerInrRate: seedRate,
      pkrPerUsdtRate: seedUsdtRate,
      usdtAddress: clampStr(paymentSettings.usdtAddress, 160),
      usdtNetwork: clampStr(paymentSettings.usdtNetwork, 60),
      usdtQrUrl: clampStr(paymentSettings.usdtQrUrl, 120000),
      updatedAt: serverTimestamp(),
    });

    for (const product of productsToSeed.slice(0, 25)) {
      const thumbs = (product.thumbnails || [product.previewImage])
        .map((t) => clampStr(t, 80000))
        .filter(Boolean)
        .slice(0, 3);
      if (thumbs.length === 0) thumbs.push(clampStr(product.previewImage, 80000));

      const docData: Record<string, unknown> = {
        id: clampStr(product.id, 128),
        brandPrefix: clampStr(product.brandPrefix, 20) || 'AWE',
        format: product.format,
        fileSize: clampStr(product.fileSize, 40),
        fileName: clampStr(product.fileName, 120),
        title: clampStr(product.title, 140),
        subtitle: clampStr(product.subtitle, 240),
        description: clampStr(product.description, 2000),
        isFree: Boolean(product.isFree),
        pricePkr: product.isFree ? 0 : Math.max(0, Number(product.pricePkr) || 0),
        priceUsdt: product.isFree
          ? 0
          : Math.max(0, Number(product.priceUsdt) || 0),
        deliveryNote: clampStr(product.deliveryNote, 60) || 'Direct Verified',
        previewImage: clampStr(product.previewImage, 80000),
        thumbnails: thumbs,
        freeDownloadUrl: product.isFree
          ? clampStr(product.downloadUrl, 1000)
          : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (!product.isFree && product.originalPricePkr) {
        docData.originalPricePkr = Number(product.originalPricePkr);
      }
      if (product.discountBadge) {
        docData.discountBadge = clampStr(product.discountBadge, 40);
      }
      if (product.offerTag) {
        docData.offerTag = clampStr(product.offerTag, 60);
      }
      if (product.noteBox) {
        docData.noteBox = clampStr(product.noteBox, 500);
      }
      if (product.bonusNote) {
        docData.bonusNote = clampStr(product.bonusNote, 500);
      }
      const rawSeedDemo = normalizeDemoVideoUrl(product.demoVideoUrl);
      if (rawSeedDemo) {
        docData.demoVideoUrl = rawSeedDemo;
      }
      const rawSeedPred = normalizeDemoPredictorUrl(product.demoPredictorUrl);
      if (rawSeedPred) {
        docData.demoPredictorUrl = rawSeedPred;
      }
      if (product.depositGateEnabled) {
        docData.depositGateEnabled = true;
        if (product.requiredDepositAmount && product.requiredDepositAmount >= 1) {
          docData.requiredDepositAmount = Math.round(product.requiredDepositAmount);
        }
        if (product.depositInviteUrl && /^https:\/\//i.test(product.depositInviteUrl)) {
          docData.depositInviteUrl = clampStr(product.depositInviteUrl, 500);
        }
        if (product.depositInviteCode) {
          docData.depositInviteCode = clampStr(product.depositInviteCode, 40);
        }
      }

      batch.set(doc(db, 'products', product.id), docData);
      batch.set(doc(db, 'product_deliverables', product.id), {
        productId: product.id,
        downloadUrl: clampStr(product.downloadUrl, 1000),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordProductStat(
  productId: string,
  event: 'click' | 'view' | 'buyClick',
  isUniqueVisit = false
): Promise<void> {
  const cleanId = clampStr(productId, 128);
  if (!cleanId || !/^[a-zA-Z0-9_-]+$/.test(cleanId)) return;

  try {
    await setDoc(
      doc(db, 'product_stats', cleanId),
      {
        productId: cleanId,
        views: increment(event === 'view' ? 1 : 0),
        uniqueVisitors: increment(event === 'view' && isUniqueVisit ? 1 : 0),
        clicks: increment(event === 'click' ? 1 : 0),
        buyClicks: increment(event === 'buyClick' ? 1 : 0),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking analytics write — never interrupt user browsing or checkout
  }
}

export function subscribeProductStats(
  onStats: (stats: Record<string, ProductStats>) => void,
  onSyncError: (err: Error) => void
): () => void {
  const q = query(collection(db, 'product_stats'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, ProductStats> = {};
      snapshot.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const pid = String(d.productId || docSnap.id);
        map[pid] = {
          productId: pid,
          views: Math.max(0, Number(d.views) || 0),
          uniqueVisitors: Math.max(0, Number(d.uniqueVisitors) || 0),
          clicks: Math.max(0, Number(d.clicks) || 0),
          buyClicks: Math.max(0, Number(d.buyClicks) || 0),
          updatedAt: timestampToIso(d.updatedAt),
        };
      });
      onStats(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'product_stats');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );
}
