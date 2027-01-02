import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import nodemailer from 'nodemailer';
import path from 'path';
import QRCode from 'qrcode';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DEFAULT_OWNER_EMAIL = 'colourtradingofficial786@gmail.com';
const DEFAULT_SHARED_APP_URL =
  'https://ais-pre-nn2bqexprnzybihcm443ig-1039254637113.asia-east1.run.app';
const PRODUCT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,120}$/;
const ALLOWED_PAYMENT_METHODS = new Set([
  'NayaPay',
  'PhonePe',
  'USDT',
  'Wallet',
  'JazzCash',
  'Easypaisa',
]);
const ORDER_ID_PATTERN = /^ORD-\d{6}(-[a-f0-9]{4})?$/;
const USERNAME_PATTERN = /^[a-z0-9_.]{3,30}$/;

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 8;
const DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;
const APPROVE_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const OG_CACHE_TTL_MS = 60 * 1000;

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

const ipHits = new Map<string, number[]>();
const sentOrderIds = new Map<string, number>();

interface OgProductMeta {
  id: string;
  title: string;
  description: string;
  previewImage: string;
  isFree: boolean;
  pricePkr: number;
}

const ogProductCache = new Map<
  string,
  { meta: OgProductMeta | null; expiresAt: number }
>();

function loadFirebaseConfigForOg(): {
  projectId: string;
  databaseId: string;
  apiKey: string;
} | null {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
      apiKey?: string;
    };
    if (!raw.projectId || !raw.firestoreDatabaseId) return null;
    return {
      projectId: raw.projectId,
      databaseId: raw.firestoreDatabaseId,
      apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '',
    };
  } catch {
    return null;
  }
}

const FIREBASE_OG_CFG = loadFirebaseConfigForOg();

// --- Server-Side Telegram Bot Auto-Sender ---
const DEFAULT_BLOGGER_STORE_URL = 'https://expertstore2.netlify.app';
const TELEGRAM_TOKEN_PATTERN = /^\d{6,14}:[A-Za-z0-9_-]{25,64}$/;
const TELEGRAM_SCHEDULER_TICK_MS = 60 * 1000;
const TELEGRAM_MAX_SUBSCRIBERS = 5000;

const TELEGRAM_MAX_INQUIRIES = 100;
const TELEGRAM_STORE_CACHE_TTL_MS = 15 * 1000;
const TELEGRAM_ADMIN_LINK_TTL_MS = 10 * 60 * 1000;

const DEFAULT_PHONEPE_QR_PATH = '/assets/aistudio/phonepe_qr_rohit_clean.png';
const DEFAULT_PHONEPE_TITLE = 'Rohit Pandit (PhonePe UPI)';
const DEFAULT_PHONEPE_UPI = '7256944037-3@ybl';
const DEFAULT_NAYAPAY_TITLE = 'Muhammad Asif';
const DEFAULT_USDT_ADDRESS = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';
const DEFAULT_USDT_NETWORK = 'TRC20 / BEP20';
const LEGACY_PHONEPE_QR_PATHS = [
  '/assets/aistudio/Screenshot_20261217-181211_432c5b83.jpg',
  '/assets/aistudio/phonepe_qr_koderma_clean.png',
];

interface TelegramCartItem {
  productId: string;
  quantity: number;
}

interface TelegramSubscriber {
  chatId: number;
  firstName: string;
  username: string;
  joinedAt: number;
  lastSentAt: number;
  sendCount: number;
  referredByChatId?: number;
  botReferralsCount?: number;
  linkedStoreAccount?: string;
  cart?: TelegramCartItem[];
}

interface TelegramPendingPayment {
  productKey: string;
  productId: string;
  productTitle: string;
  method: 'PhonePe' | 'NayaPay' | 'USDT';
  amountLabel: string;
  basePkr: number;
  baseUsdt: number;
  bundlePercent: number;
  couponCode?: string;
  couponPercent?: number;
  finalInr: number;
  finalPkr: number;
  finalUsdt: number;
  isCart?: boolean;
  startedAt: number;
}

interface TelegramOrderInquiry {
  id: string;
  chatId: string;
  firstName: string;
  username: string;
  productId: string;
  productTitle: string;
  method: 'PhonePe' | 'NayaPay' | 'USDT';
  amountLabel: string;
  transactionId: string;
  hasScreenshot?: boolean;
  createdAt: string;
}

interface LiveStoreProduct {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  format: string;
  fileSize: string;
  isFree: boolean;
  pricePkr: number;
  originalPricePkr: number;
  priceUsdt: number;
  discountBadge: string;
  offerTag: string;
  deliveryNote: string;
  bonusNote: string;
  freeDownloadUrl: string;
  demoVideoUrl: string;
  previewImage: string;
}

interface LiveStoreSnapshot {
  storeName: string;
  liveOfferEnabled: boolean;
  liveOfferText: string;
  bundleEnabled: boolean;
  bundleMinItems: number;
  bundleDiscountPercent: number;
  supportPhone: string;
  supportWhatsApp: string;
  supportTelegram: string;
  supportTelegramSupport: string;
  nayapayTitle: string;
  nayapayNumber: string;
  nayapayQrUrl: string;
  phonepeTitle: string;
  phonepeUpiId: string;
  phonepeQrUrl: string;
  usdtAddress: string;
  usdtNetwork: string;
  usdtQrUrl: string;
  pkrPerInrRate: number;
  pkrPerUsdtRate: number;
  referralEnabled: boolean;
  commissionPercent: number;
  rewardEnabled: boolean;
  rewardRequiredInvites: number;
  rewardRequiredBuyers: number;
  publicSiteUrl: string;
  products: LiveStoreProduct[];
  catalogSource: 'firestore' | 'starter';
  fetchedAt: number;
}

const STARTER_STORE_PRODUCTS: LiveStoreProduct[] = [
  {
    id: 'prod-wingo-analyzer-pro',
    title: 'Wingo Analyzer Pro Edition',
    subtitle: 'Password ke liye DM karein · Single-file offline web panel',
    description:
      'Complete standalone HTML dashboard built for rapid pattern tracking, period history comparison, and clean 1-minute / 3-minute session logs directly inside any mobile browser.',
    format: 'HTML',
    fileSize: '461 KB',
    isFree: false,
    pricePkr: 500,
    originalPricePkr: 650,
    priceUsdt: 1.8,
    discountBadge: '20% OFF',
    offerTag: 'Launch Offer',
    deliveryNote: 'Direct Verified',
    bonusNote: 'Includes 5% reseller cashback on 3+ bundle orders & free minor patch updates.',
    freeDownloadUrl: '',
    demoVideoUrl: '',
    previewImage: '',
  },
  {
    id: 'prod-apk-utility-free',
    title: 'Wingo Pattern Tracker APK',
    subtitle: 'Free community edition · Android 9+ compatible',
    description:
      'Lightweight mobile companion app featuring clean session note-taking, quick probability ratios, and dark/light viewing modes with zero ads.',
    format: 'APK',
    fileSize: '8.4 MB',
    isFree: true,
    pricePkr: 0,
    originalPricePkr: 0,
    priceUsdt: 0,
    discountBadge: 'FREE',
    offerTag: 'Free Release',
    deliveryNote: 'Instant Access',
    bonusNote: 'Free forever for all store visitors — share with your group.',
    freeDownloadUrl: '',
    demoVideoUrl: '',
    previewImage: '',
  },
  {
    id: 'prod-video-masterclass',
    title: '3-Step Trend & Risk Masterclass',
    subtitle: 'Urdu/Hindi full HD breakdown · 28 min step-by-step guide',
    description:
      'Detailed screen-recorded walkthrough explaining streak reversals, stop-loss boundaries, 3-level capital split rules, and real chart reading mistakes to avoid.',
    format: 'VIDEO',
    fileSize: '142 MB',
    isFree: false,
    pricePkr: 800,
    originalPricePkr: 1000,
    priceUsdt: 2.9,
    discountBadge: '20% OFF',
    offerTag: 'Launch Offer',
    deliveryNote: 'Direct Verified',
    bonusNote: 'Includes downloadable PDF cheat-sheet inside the verified order link.',
    freeDownloadUrl: '',
    demoVideoUrl: '',
    previewImage: '',
  },
  {
    id: 'prod-trend-calculator-tool',
    title: 'Color Prediction Analysis PDF',
    subtitle: 'Instant recovery & trend guide · Offline Color Prediction PDF',
    description:
      'Complete Color Prediction Analysis PDF covering 2x, 2.5x, and 3x stage planning, period trend reading, and bankroll discipline so you never miscalculate mid-round.',
    format: 'PDF',
    fileSize: '318 KB',
    isFree: true,
    pricePkr: 0,
    originalPricePkr: 0,
    priceUsdt: 0,
    discountBadge: 'FREE',
    offerTag: 'Analysis PDF',
    deliveryNote: 'Instant Access',
    bonusNote: 'Free Color Prediction PDF released by Expert Store.',
    freeDownloadUrl: '',
    demoVideoUrl: '',
    previewImage: '',
  },
  {
    id: 'prod-vip-apk-bot',
    title: 'Signal Hub Pro Android APK',
    subtitle: 'Password ke liye DM karein · Built-in alert overlay',
    description:
      'Premium Android APK packed with dual-server period sync, sound alerts for streak triggers, and clean floating mini-panel support for multitasking.',
    format: 'APK',
    fileSize: '12.6 MB',
    isFree: false,
    pricePkr: 1200,
    originalPricePkr: 1500,
    priceUsdt: 4.3,
    discountBadge: '20% OFF',
    offerTag: 'Best Seller',
    deliveryNote: 'Direct Verified',
    bonusNote: 'Resellers get 15% discount on bulk license requests.',
    freeDownloadUrl: '',
    demoVideoUrl: '',
    previewImage: '',
  },
  {
    id: 'prod-html-matrix-sheet',
    title: 'Big/Small Heat Matrix Panel',
    subtitle: 'Mobile-first responsive HTML chart & color cycle logger',
    description:
      'Visual 50-round grid tracker showing Big/Small and Red/Green/Violet heat distribution at a glance with automatic streak counters.',
    format: 'HTML',
    fileSize: '524 KB',
    isFree: false,
    pricePkr: 450,
    originalPricePkr: 600,
    priceUsdt: 1.6,
    discountBadge: '25% OFF',
    offerTag: 'Launch Offer',
    deliveryNote: 'Direct Verified',
    bonusNote: 'Free theme switch (Clean Light & High Contrast) built in.',
    freeDownloadUrl: '',
    demoVideoUrl: '',
    previewImage: '',
  },
];

interface TelegramBotConfigState {
  enabled: boolean;
  targetUrl: string;
  buttonText: string;
  welcomeMessage: string;
  hourlyMessage: string;
  intervalMinutes: number;
}

const telegramState: {
  panelToken: string;
  tokenSource: 'none' | 'env' | 'panel';
  botUsername: string;
  botFirstName: string;
  ownerChatId: number | null;
  ownerChatIdDirty: boolean;
  ownerConfigDirty: boolean;
  adminLinkCode: string;
  adminLinkExpiresAt: number;
  config: TelegramBotConfigState;
  subscribers: Map<number, TelegramSubscriber>;
  pendingPayments: Map<number, TelegramPendingPayment>;
  linkingAccountChats: Map<number, number>;
  waitingCouponChats: Map<number, number>;
  waitingSearchChats: Map<number, number>;
  ownerPostingChats: Map<number, number>;
  ownerEditChats: Map<number, { field: 'url' | 'btn' | 'welcome' | 'hourly'; expiresAt: number }>;
  inquiries: TelegramOrderInquiry[];
  prodKeyToId: Map<string, string>;
  prodIdToKey: Map<string, string>;
  nextProdKeyIndex: number;
  storeCache: LiveStoreSnapshot | null;
  updateOffset: number;
  pollingBusy: boolean;
  schedulerBusy: boolean;
  webhookClearedForToken: string;
  totalSent: number;
  lastPollAt: number | null;
  lastBroadcastAt: number | null;
  lastError: string;
  cloudLoaded: boolean;
  cloudSaved: boolean;
  cloudSaveError: string;
  pollLoopActive: boolean;
  pollLoopRunId: number;
  schedulerTimer: ReturnType<typeof setInterval> | null;
} = {
  panelToken: '',
  tokenSource: 'none',
  botUsername: '',
  botFirstName: '',
  ownerChatId: null,
  ownerChatIdDirty: false,
  ownerConfigDirty: false,
  adminLinkCode: '',
  adminLinkExpiresAt: 0,
  config: {
    enabled: false,
    targetUrl: DEFAULT_BLOGGER_STORE_URL,
    buttonText: 'Open Expert Store',
    welcomeMessage:
      'Yahan aapko WinGo & Color Predictors, HTML hack files, Android APKs, trick videos aur PDF guides instant verified access ke sath milte hain.',
    hourlyMessage:
      'Latest WinGo & Color Predictors, HTML tools, APKs aur VIP offers live hain — neeche button se abhi store open karein!',
    intervalMinutes: 60,
  },
  subscribers: new Map<number, TelegramSubscriber>(),
  pendingPayments: new Map<number, TelegramPendingPayment>(),
  linkingAccountChats: new Map<number, number>(),
  waitingCouponChats: new Map<number, number>(),
  waitingSearchChats: new Map<number, number>(),
  ownerPostingChats: new Map<number, number>(),
  ownerEditChats: new Map<number, { field: 'url' | 'btn' | 'welcome' | 'hourly'; expiresAt: number }>(),
  inquiries: [],
  prodKeyToId: new Map<string, string>(),
  prodIdToKey: new Map<string, string>(),
  nextProdKeyIndex: 1,
  storeCache: null,
  updateOffset: 0,
  pollingBusy: false,
  schedulerBusy: false,
  webhookClearedForToken: '',
  totalSent: 0,
  lastPollAt: null,
  lastBroadcastAt: null,
  lastError: '',
  cloudLoaded: false,
  cloudSaved: false,
  cloudSaveError: '',
  pollLoopActive: false,
  pollLoopRunId: 0,
  schedulerTimer: null,
};

function getActiveTelegramToken(): string {
  if (telegramState.panelToken && TELEGRAM_TOKEN_PATTERN.test(telegramState.panelToken)) {
    telegramState.tokenSource = 'panel';
    return telegramState.panelToken;
  }
  const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (envToken && TELEGRAM_TOKEN_PATTERN.test(envToken)) {
    telegramState.tokenSource = 'env';
    return envToken;
  }
  telegramState.tokenSource = 'none';
  return '';
}

function maskTelegramToken(token: string): string {
  if (!token) return '';
  const sep = token.indexOf(':');
  if (sep < 0) return '••••••';
  const idPart = token.slice(0, sep);
  const tail = token.slice(-4);
  return `${idPart}:••••${tail}`;
}

function sanitizeTelegramTargetUrl(raw: unknown): string {
  const s = cleanText(raw, 400);
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString().slice(0, 400);
  } catch {
    return '';
  }
}

function sanitizeTelegramImageUrl(raw: unknown): string {
  const s = cleanText(raw, 500);
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 500);
  } catch {
    return '';
  }
}

async function callTelegramApi<T = unknown>(
  token: string,
  method: string,
  body?: Record<string, unknown>,
  timeoutMs = 10000
): Promise<{ ok: boolean; status: number; result?: T; description?: string }> {
  const url = `https://api.telegram.org/bot${token}/${method}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: T;
      description?: string;
    };
    return {
      ok: Boolean(resp.ok && json.ok),
      status: resp.status,
      result: json.result,
      description: typeof json.description === 'string' ? json.description : undefined,
    };
  } catch {
    return { ok: false, status: 0, description: 'Network request to Telegram failed.' };
  } finally {
    clearTimeout(timer);
  }
}

function getOrAssignProdKey(productId: string): string {
  const existing = telegramState.prodIdToKey.get(productId);
  if (existing) return existing;
  const key = `k${telegramState.nextProdKeyIndex++}`;
  telegramState.prodIdToKey.set(productId, key);
  telegramState.prodKeyToId.set(key, productId);
  return key;
}

function appendStoreQueryParams(baseUrl: string, params: Record<string, string>): string {
  const safeBase = sanitizeTelegramTargetUrl(baseUrl) || DEFAULT_BLOGGER_STORE_URL;
  try {
    const parsed = new URL(safeBase);
    for (const [k, v] of Object.entries(params)) {
      if (v) parsed.searchParams.set(k, v);
    }
    return parsed.toString();
  } catch {
    return safeBase;
  }
}

function toSafeTelegramUrl(raw: string): string {
  const clean = cleanText(raw, 120);
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return sanitizeTelegramTargetUrl(clean);
  const handle = clean.replace(/^@/, '').replace(/[^A-Za-z0-9_]/g, '');
  return handle ? `https://t.me/${handle}` : '';
}

function toSafeWhatsAppUrl(raw: string): string {
  const digits = cleanText(raw, 40).replace(/\D/g, '');
  return digits.length >= 7 ? `https://wa.me/${digits}` : '';
}

function formatInrFromPkr(pricePkr: number, rate: number): number {
  if (!Number.isFinite(pricePkr) || pricePkr <= 0) return 0;
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 3.25;
  return Math.max(1, Math.round(pricePkr / safeRate));
}

function isHotOrVipProduct(p: LiveStoreProduct): boolean {
  const text = `${p.offerTag} ${p.discountBadge} ${p.title}`.toLowerCase();
  return (
    !p.isFree &&
    (Boolean(p.discountBadge) ||
      Boolean(p.offerTag) ||
      (p.originalPricePkr > 0 && p.originalPricePkr > p.pricePkr) ||
      /\b(vip|hot|pro|best|sale|offer|top)\b/.test(text))
  );
}

async function fetchPublicFirestoreDoc(docPath: string): Promise<Record<string, unknown> | null> {
  if (!FIREBASE_OG_CFG?.projectId || !FIREBASE_OG_CFG?.databaseId) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_OG_CFG.projectId
  )}/databases/${encodeURIComponent(
    FIREBASE_OG_CFG.databaseId
  )}/documents/${docPath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    const json = (await resp.json().catch(() => ({}))) as {
      fields?: Record<string, unknown>;
    };
    return json.fields || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPublicFirestoreProducts(): Promise<LiveStoreProduct[]> {
  if (!FIREBASE_OG_CFG?.projectId || !FIREBASE_OG_CFG?.databaseId) return [];
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_OG_CFG.projectId
  )}/databases/${encodeURIComponent(
    FIREBASE_OG_CFG.databaseId
  )}/documents/products?pageSize=100`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return [];
    const json = (await resp.json().catch(() => ({}))) as {
      documents?: Array<{ name?: string; fields?: Record<string, unknown> }>;
    };
    const docs = Array.isArray(json.documents) ? json.documents : [];
    const items: LiveStoreProduct[] = [];
    for (const d of docs) {
      const f = d.fields;
      if (!f) continue;
      const fallbackId = (d.name || '').split('/').pop() || '';
      const id = readFsString(f, 'id') || fallbackId;
      const title = readFsString(f, 'title');
      if (!id || !title || !PRODUCT_ID_PATTERN.test(id)) continue;
      getOrAssignProdKey(id);
      const rawDemo = readFsString(f, 'demoVideoUrl');
      const rawFree = readFsString(f, 'freeDownloadUrl');
      const rawImg = readFsString(f, 'previewImage');
      items.push({
        id,
        title: title.slice(0, 140),
        subtitle: readFsString(f, 'subtitle').slice(0, 240),
        description: readFsString(f, 'description').slice(0, 1200),
        format: (readFsString(f, 'format') || 'FILE').toUpperCase(),
        fileSize: readFsString(f, 'fileSize').slice(0, 40),
        isFree: readFsBool(f, 'isFree'),
        pricePkr: Math.max(0, Math.round(readFsNumber(f, 'pricePkr'))),
        originalPricePkr: Math.max(0, Math.round(readFsNumber(f, 'originalPricePkr'))),
        priceUsdt: Math.max(0, Math.round(readFsNumber(f, 'priceUsdt') * 100) / 100),
        discountBadge: readFsString(f, 'discountBadge').slice(0, 40),
        offerTag: readFsString(f, 'offerTag').slice(0, 60),
        deliveryNote: readFsString(f, 'deliveryNote').slice(0, 60),
        bonusNote: readFsString(f, 'bonusNote').slice(0, 300),
        freeDownloadUrl: sanitizeTelegramTargetUrl(rawFree),
        demoVideoUrl: /^https:\/\//i.test(rawDemo) ? sanitizeTelegramTargetUrl(rawDemo) : '',
        previewImage: /^https:\/\//i.test(rawImg) ? sanitizeTelegramTargetUrl(rawImg) : '',
      });
    }
    items.sort((a, b) => Number(a.isFree) - Number(b.isFree));
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function getLiveStoreSnapshot(forceRefresh = false): Promise<LiveStoreSnapshot> {
  const now = Date.now();
  if (
    !forceRefresh &&
    telegramState.storeCache &&
    now - telegramState.storeCache.fetchedAt < TELEGRAM_STORE_CACHE_TTL_MS
  ) {
    return telegramState.storeCache;
  }

  const [settingsF, paymentsF, refF, products] = await Promise.all([
    fetchPublicFirestoreDoc('store/settings'),
    fetchPublicFirestoreDoc('store/payments'),
    fetchPublicFirestoreDoc('store/referral_settings'),
    fetchPublicFirestoreProducts(),
  ]);

  const rawStoreName = settingsF ? readFsString(settingsF, 'storeName') : '';
  const storeName =
    !rawStoreName || /asif\s*wingo/i.test(rawStoreName) ? 'Expert Store' : rawStoreName;

  const pkrPerInrRate =
    paymentsF && readFsNumber(paymentsF, 'pkrPerInrRate') > 0
      ? readFsNumber(paymentsF, 'pkrPerInrRate')
      : 3.25;
  const pkrPerUsdtRate =
    paymentsF && readFsNumber(paymentsF, 'pkrPerUsdtRate') > 0
      ? readFsNumber(paymentsF, 'pkrPerUsdtRate')
      : 280;

  const rawPublicSite = refF ? sanitizeTelegramTargetUrl(readFsString(refF, 'publicSiteUrl')) : '';
  const publicSiteUrl =
    rawPublicSite ||
    sanitizeTelegramTargetUrl(telegramState.config.targetUrl) ||
    DEFAULT_BLOGGER_STORE_URL;

  const usingFirestore = products.length > 0;
  const resolvedProducts = usingFirestore ? products : STARTER_STORE_PRODUCTS;
  for (const p of resolvedProducts) {
    getOrAssignProdKey(p.id);
  }

  const rawPhonepeQr = paymentsF ? readFsString(paymentsF, 'phonepeQrUrl').trim() : '';
  const usingLegacyPhonepe =
    !rawPhonepeQr || LEGACY_PHONEPE_QR_PATHS.includes(rawPhonepeQr);
  const rawPhonepeTitle = paymentsF ? readFsString(paymentsF, 'phonepeTitle').trim() : '';
  const rawPhonepeUpiId = paymentsF ? readFsString(paymentsF, 'phonepeUpiId').trim() : '';

  const snap: LiveStoreSnapshot = {
    storeName,
    liveOfferEnabled: settingsF ? readFsBool(settingsF, 'liveOfferEnabled') : true,
    liveOfferText:
      settingsF && readFsString(settingsF, 'liveOfferText')
        ? readFsString(settingsF, 'liveOfferText')
        : 'Har kism ke PDF, HTML Hack Files & Trick Videos — sab yahan available hain!',
    bundleEnabled: settingsF ? readFsBool(settingsF, 'bundleEnabled') : false,
    bundleMinItems: settingsF ? Math.max(2, Math.round(readFsNumber(settingsF, 'bundleMinItems') || 2)) : 2,
    bundleDiscountPercent: settingsF ? Math.max(0, Math.round(readFsNumber(settingsF, 'bundleDiscountPercent'))) : 0,
    supportPhone: settingsF ? readFsString(settingsF, 'supportPhone') : '',
    supportWhatsApp: settingsF ? readFsString(settingsF, 'supportWhatsApp') : '',
    supportTelegram: (settingsF && readFsString(settingsF, 'supportTelegram')) || '@AsifWingoExpert',
    supportTelegramSupport:
      (settingsF && readFsString(settingsF, 'supportTelegramSupport')) || '@WinGoProAdmin',
    nayapayTitle: (paymentsF && readFsString(paymentsF, 'nayapayTitle')) || DEFAULT_NAYAPAY_TITLE,
    nayapayNumber: (paymentsF && readFsString(paymentsF, 'nayapayNumber')) || '',
    nayapayQrUrl: paymentsF ? readFsString(paymentsF, 'nayapayQrUrl').trim() : '',
    phonepeTitle:
      usingLegacyPhonepe &&
      (!rawPhonepeTitle ||
        rawPhonepeTitle === 'PhonePe India (UPI)' ||
        rawPhonepeTitle === 'Basanti Devi (PhonePe UPI)')
        ? DEFAULT_PHONEPE_TITLE
        : rawPhonepeTitle || DEFAULT_PHONEPE_TITLE,
    phonepeUpiId:
      usingLegacyPhonepe &&
      (!rawPhonepeUpiId || rawPhonepeUpiId === 'koderma72569440371@axl')
        ? DEFAULT_PHONEPE_UPI
        : rawPhonepeUpiId,
    phonepeQrUrl: usingLegacyPhonepe ? DEFAULT_PHONEPE_QR_PATH : rawPhonepeQr,
    usdtAddress: (paymentsF && readFsString(paymentsF, 'usdtAddress')) || DEFAULT_USDT_ADDRESS,
    usdtNetwork: (paymentsF && readFsString(paymentsF, 'usdtNetwork')) || DEFAULT_USDT_NETWORK,
    usdtQrUrl: paymentsF ? readFsString(paymentsF, 'usdtQrUrl').trim() : '',
    pkrPerInrRate,
    pkrPerUsdtRate,
    referralEnabled: refF ? readFsBool(refF, 'enabled') : true,
    commissionPercent: refF ? Math.max(0, Math.round(readFsNumber(refF, 'commissionPercent'))) : 10,
    rewardEnabled: refF ? readFsBool(refF, 'rewardEnabled') !== false : true,
    rewardRequiredInvites:
      refF && readFsNumber(refF, 'rewardRequiredInvites') >= 1
        ? Math.round(readFsNumber(refF, 'rewardRequiredInvites'))
        : 5,
    rewardRequiredBuyers:
      refF && readFsNumber(refF, 'rewardRequiredBuyers') >= 1
        ? Math.round(readFsNumber(refF, 'rewardRequiredBuyers'))
        : 2,
    publicSiteUrl,
    products: resolvedProducts,
    catalogSource: usingFirestore ? 'firestore' : 'starter',
    fetchedAt: now,
  };

  telegramState.storeCache = snap;
  return snap;
}

type TgInlineButton =
  | { text: string; url: string }
  | { text: string; callback_data: string }
  | { text: string; web_app: { url: string } };

function resolveLiveMiniAppBaseUrl(): string {
  const fromEnv = sanitizeTelegramTargetUrl(process.env.APP_URL || '');
  if (fromEnv && /^https:\/\//i.test(fromEnv)) return fromEnv.replace(/\/+$/, '');
  return DEFAULT_SHARED_APP_URL.replace(/\/+$/, '');
}

function isBotOwnerChat(chatId: number): boolean {
  return Boolean(telegramState.ownerChatId && telegramState.ownerChatId === chatId);
}

type PaymentQrAsset =
  | {
      kind: 'buffer';
      buffer: Buffer;
      mime: string;
      filename: string;
    }
  | {
      kind: 'url';
      url: string;
      filename: string;
    };

function isMeaningfulPaymentNumber(raw: string): boolean {
  const s = (raw || '').trim();
  if (!s) return false;
  if (/^qr\s*code$/i.test(s) || /^scan\s*qr$/i.test(s)) return false;
  return true;
}

function getLocalTrustedQrBuffer(assetPath: string): { buffer: Buffer; mime: string; filename: string } | null {
  if (!assetPath.startsWith('/assets/aistudio/')) return null;
  const baseName = path.basename(assetPath);
  if (!/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/i.test(baseName)) return null;
  const candidates = [
    path.resolve(__dirname, 'public', 'assets', 'aistudio', baseName),
    path.resolve(__dirname, 'dist', 'assets', 'aistudio', baseName),
  ];
  for (const full of candidates) {
    try {
      if (fs.existsSync(full)) {
        const stat = fs.statSync(full);
        if (stat.isFile() && stat.size > 0 && stat.size <= 3 * 1024 * 1024) {
          const ext = path.extname(baseName).toLowerCase();
          const mime =
            ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
          return { buffer: fs.readFileSync(full), mime, filename: baseName };
        }
      }
    } catch {
      // ignore missing/unreadable candidate
    }
  }
  return null;
}

async function resolvePaymentQrAsset(
  snap: LiveStoreSnapshot,
  method: 'PhonePe' | 'NayaPay' | 'USDT',
  exactAmountInr?: number
): Promise<PaymentQrAsset | null> {
  const slug = method.toLowerCase();
  const rawCustom =
    method === 'NayaPay'
      ? snap.nayapayQrUrl
      : method === 'USDT'
      ? snap.usdtQrUrl
      : snap.phonepeQrUrl || DEFAULT_PHONEPE_QR_PATH;

  const trimmed = (rawCustom || '').trim();

  // 1) Uploaded base64 QR image (data:image/...;base64,...)
  if (trimmed.startsWith('data:image/')) {
    const m = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
    if (m) {
      const mime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 0 && buf.length <= 2 * 1024 * 1024) {
        const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
        return {
          kind: 'buffer',
          buffer: buf,
          mime,
          filename: `expert-store-${slug}-qr.${ext}`,
        };
      }
    }
  }

  // 2) Decoded QR payload (qr:...)
  if (trimmed.startsWith('qr:')) {
    const payload = trimmed.slice(3).trim();
    if (payload) {
      try {
        const buf = await QRCode.toBuffer(payload, {
          type: 'png',
          width: 720,
          margin: 3,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        return {
          kind: 'buffer',
          buffer: buf,
          mime: 'image/png',
          filename: `expert-store-${slug}-qr.png`,
        };
      } catch {
        // fall through to generated QR
      }
    }
  }

  // 3) Local trusted asset (e.g. /assets/aistudio/phonepe_qr_rohit_clean.png)
  if (trimmed.startsWith('/assets/aistudio/')) {
    const local = getLocalTrustedQrBuffer(trimmed);
    if (local) {
      return {
        kind: 'buffer',
        buffer: local.buffer,
        mime: local.mime,
        filename: `expert-store-${slug}-qr${path.extname(local.filename) || '.png'}`,
      };
    }
  }

  // 4) Safe external HTTPS URL (passed straight to Telegram API without server fetch)
  if (/^https:\/\//i.test(trimmed)) {
    const safeUrl = sanitizeTelegramTargetUrl(trimmed);
    if (safeUrl) {
      return {
        kind: 'url',
        url: safeUrl,
        filename: `expert-store-${slug}-qr.png`,
      };
    }
  }

  // 5) Crisp auto-generated fallback QR from live payment credentials
  let fallbackPayload = '';
  if (method === 'PhonePe' && snap.phonepeUpiId) {
    const params = new URLSearchParams({
      pa: snap.phonepeUpiId,
      pn: snap.phonepeTitle || snap.storeName,
      cu: 'INR',
    });
    if (exactAmountInr && exactAmountInr > 0) {
      params.set('am', String(Math.round(exactAmountInr)));
    }
    fallbackPayload = `upi://pay?${params.toString()}`;
  } else if (method === 'NayaPay' && isMeaningfulPaymentNumber(snap.nayapayNumber)) {
    fallbackPayload = snap.nayapayNumber;
  } else if (method === 'USDT' && snap.usdtAddress) {
    fallbackPayload = snap.usdtAddress;
  }

  if (fallbackPayload) {
    try {
      const buf = await QRCode.toBuffer(fallbackPayload, {
        type: 'png',
        width: 720,
        margin: 3,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      return {
        kind: 'buffer',
        buffer: buf,
        mime: 'image/png',
        filename: `expert-store-${slug}-qr.png`,
      };
    } catch {
      return null;
    }
  }
  return null;
}

function stripHtmlFallback(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

async function callTelegramMultipart(
  token: string,
  method: string,
  fields: Record<string, string>,
  fileField: string,
  asset: { buffer: Buffer; mime: string; filename: string },
  timeoutMs = 15000
): Promise<{ ok: boolean; status: number; description?: string; result?: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) {
      form.append(k, v);
    }
    const u8 = new Uint8Array(asset.buffer);
    form.append(fileField, new Blob([u8], { type: asset.mime }), asset.filename);
    const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
      result?: unknown;
    };
    return {
      ok: Boolean(resp.ok && json.ok),
      status: resp.status,
      description: json.description,
      result: json.result,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      description: err instanceof Error ? err.message : 'Telegram upload error',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function sendTelegramPhotoWithKeyboard(
  token: string,
  chatId: number,
  asset: PaymentQrAsset | null,
  captionHtml: string,
  keyboard: TgInlineButton[][]
): Promise<{ ok: boolean; blocked: boolean; error?: string }> {
  if (!asset) {
    return sendTelegramView(token, chatId, captionHtml, keyboard);
  }
  const safeCaption = captionHtml.trim().slice(0, 1020);
  const plainCaption = stripHtmlFallback(safeCaption);
  const markupStr = JSON.stringify({ inline_keyboard: keyboard });

  const trySend = async (caption: string, useHtml: boolean) => {
    if (asset.kind === 'url') {
      const body: Record<string, unknown> = {
        chat_id: chatId,
        photo: asset.url,
        caption,
        reply_markup: { inline_keyboard: keyboard },
      };
      if (useHtml) body.parse_mode = 'HTML';
      return callTelegramApi(token, 'sendPhoto', body, 12000);
    }
    const fields: Record<string, string> = {
      chat_id: String(chatId),
      caption,
      reply_markup: markupStr,
    };
    if (useHtml) fields.parse_mode = 'HTML';
    return callTelegramMultipart(token, 'sendPhoto', fields, 'photo', asset, 15000);
  };

  let resp = await trySend(safeCaption, true);
  if (!resp.ok && (resp.description || '').toLowerCase().includes('parse entities')) {
    resp = await trySend(plainCaption, false);
  }
  if (resp.ok) {
    telegramState.totalSent += 1;
    telegramState.lastError = '';
    return { ok: true, blocked: false };
  }
  // If Telegram rejected the photo (e.g., broken external URL), always fall back to rich text view
  return sendTelegramView(token, chatId, captionHtml, keyboard);
}

async function sendTelegramDocumentFile(
  token: string,
  chatId: number,
  asset: PaymentQrAsset | null,
  captionHtml: string,
  fallbackText: string
): Promise<{ ok: boolean; blocked: boolean; error?: string }> {
  if (!asset) {
    return sendTelegramView(token, chatId, fallbackText, [[{ text: '🏠 Menu', callback_data: 'menu' }]]);
  }
  const safeCaption = captionHtml.trim().slice(0, 1000);
  let resp: { ok: boolean; status: number; description?: string };
  if (asset.kind === 'url') {
    resp = await callTelegramApi(
      token,
      'sendDocument',
      {
        chat_id: chatId,
        document: asset.url,
        caption: safeCaption,
        parse_mode: 'HTML',
      },
      15000
    );
  } else {
    resp = await callTelegramMultipart(
      token,
      'sendDocument',
      {
        chat_id: String(chatId),
        caption: safeCaption,
        parse_mode: 'HTML',
      },
      'document',
      asset,
      15000
    );
  }
  if (resp.ok) {
    telegramState.totalSent += 1;
    return { ok: true, blocked: false };
  }
  return sendTelegramView(token, chatId, fallbackText, [[{ text: '🏠 Menu', callback_data: 'menu' }]]);
}

async function lookupPublicCoupon(
  rawCode: string
): Promise<{ code: string; percentOff: number; minOrderInr: number } | null> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code || code.length < 3 || code.length > 24) return null;
  const f = await fetchPublicFirestoreDoc(`coupons/${encodeURIComponent(code)}`);
  if (!f) return null;
  if (!readFsBool(f, 'active')) return null;
  const pct = Math.round(readFsNumber(f, 'percentOff'));
  if (!Number.isFinite(pct) || pct <= 0 || pct > 90) return null;
  const minOrderInr = Math.max(0, Math.round(readFsNumber(f, 'minOrderInr')));
  return { code, percentOff: pct, minOrderInr };
}

async function sendTelegramView(
  token: string,
  chatId: number,
  htmlText: string,
  keyboard: TgInlineButton[][],
  editMessageId?: number
): Promise<{ ok: boolean; blocked: boolean; error?: string }> {
  const safeHtml = htmlText.trim().slice(0, 3950);
  const plainFallback = stripHtmlFallback(safeHtml);

  const tryCall = async (method: string, text: string, useHtml: boolean) => {
    const body: Record<string, unknown> = {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: keyboard },
    };
    if (useHtml) body.parse_mode = 'HTML';
    if (method === 'editMessageText' && editMessageId) {
      body.message_id = editMessageId;
    }
    return callTelegramApi(token, method, body, 8000);
  };

  if (editMessageId) {
    let editResp = await tryCall('editMessageText', safeHtml, true);
    if (editResp.ok) {
      telegramState.lastError = '';
      return { ok: true, blocked: false };
    }
    const edDesc = (editResp.description || '').toLowerCase();
    if (edDesc.includes('message is not modified')) {
      return { ok: true, blocked: false };
    }
    if (edDesc.includes('parse entities')) {
      editResp = await tryCall('editMessageText', plainFallback, false);
      if (editResp.ok) {
        telegramState.lastError = '';
        return { ok: true, blocked: false };
      }
    }
  }

  let sendResp = await tryCall('sendMessage', safeHtml, true);
  if (!sendResp.ok && (sendResp.description || '').toLowerCase().includes('parse entities')) {
    sendResp = await tryCall('sendMessage', plainFallback, false);
  }
  if (sendResp.ok) {
    telegramState.totalSent += 1;
    telegramState.lastError = '';
    return { ok: true, blocked: false };
  }
  const errText = sendResp.description || 'Telegram sendMessage failed.';
  const desc = errText.toLowerCase();
  const blocked =
    sendResp.status === 403 ||
    desc.includes('blocked by the user') ||
    desc.includes('chat not found') ||
    desc.includes('deactivated');
  if (!blocked) {
    telegramState.lastError = `Send error: ${errText}`;
  }
  return { ok: false, blocked, error: errText };
}

function buildMainMenuView(
  snap: LiveStoreSnapshot,
  chatId: number
): { text: string; keyboard: TgInlineButton[][] } {
  const targetUrl =
    sanitizeTelegramTargetUrl(telegramState.config.targetUrl) || snap.publicSiteUrl;
  const buttonText =
    cleanText(telegramState.config.buttonText, 48) || 'Open Expert Store';
  const freeCount = snap.products.filter((p) => p.isFree).length;
  const hotCount = snap.products.filter(isHotOrVipProduct).length;
  const miniAppUrl = resolveLiveMiniAppBaseUrl();

  const lines: string[] = [
    `✨ <b>${escapeHtml(snap.storeName)}</b> ✨`,
    `━━━━━━━━━━━━━━━━━━`,
    escapeHtml(
      telegramState.config.welcomeMessage.trim() ||
        `Welcome to ${snap.storeName}!`
    ),
  ];
  if (snap.liveOfferEnabled && snap.liveOfferText) {
    lines.push('', `🔥 <b>LIVE OFFER</b>`, `<i>${escapeHtml(snap.liveOfferText.slice(0, 180))}</i>`);
  }
  if (snap.bundleEnabled && snap.bundleDiscountPercent > 0) {
    lines.push(
      '',
      `🎁 <b>Combo Deal:</b> Buy ${snap.bundleMinItems}+ items &amp; get <b>${snap.bundleDiscountPercent}% OFF</b>`
    );
  }
  lines.push(
    '',
    `📦 <b>${snap.products.length}</b> Products  ·  🔥 <b>${hotCount}</b> VIP/Hot  ·  🆓 <b>${freeCount}</b> Free`
  );

  const cartCount = (telegramState.subscribers.get(chatId)?.cart || []).reduce(
    (s, it) => s + Math.max(0, it.quantity || 1),
    0
  );
  const keyboard: TgInlineButton[][] = [
    [
      { text: `🛒 All Products (${snap.products.length})`, callback_data: 'cat:ALL:0' },
      { text: `🔥 VIP & Hot (${hotCount})`, callback_data: 'offers' },
    ],
    [
      { text: `🆓 Free Tools (${freeCount})`, callback_data: 'cat:FREE:0' },
      { text: '🔎 Search', callback_data: 'search' },
    ],
    [
      { text: cartCount > 0 ? `🛍️ My Cart (${cartCount})` : '🛍️ My Cart', callback_data: 'cart:view' },
      { text: `🎁 Invite ${snap.rewardRequiredInvites} → Free`, callback_data: 'refer' },
    ],
    [
      { text: '👤 My Account / Login', callback_data: 'account' },
      { text: '💳 Payment QR & Info', callback_data: 'payments' },
    ],
    [
      { text: '❓ FAQ & Support', callback_data: 'faq' },
      { text: '📱 Open Mini Store', web_app: { url: miniAppUrl } },
    ],
    [{ text: `🌐 ${buttonText}`, url: targetUrl }],
  ];
  if (isBotOwnerChat(chatId)) {
    keyboard.push([
      { text: '🛡️ Admin Panel (Owner)', callback_data: 'adm:home' },
    ]);
  }
  return { text: lines.join('\n'), keyboard };
}

function buildCatalogView(
  snap: LiveStoreSnapshot,
  cat: string,
  page: number
): { text: string; keyboard: TgInlineButton[][] } {
  const cleanCat = cat.toUpperCase();
  const filtered = snap.products.filter((p) => {
    if (cleanCat === 'ALL') return true;
    if (cleanCat === 'FREE') return p.isFree;
    if (cleanCat === 'PDF') return p.format === 'PDF' || p.format === 'TOOL';
    return p.format === cleanCat;
  });

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const labelMap: Record<string, string> = {
    ALL: 'All Products',
    HTML: 'HTML Tools',
    APK: 'Android APKs',
    VIDEO: 'Trick Videos',
    PDF: 'Analysis PDFs',
    FREE: 'Free Downloads',
  };

  const lines: string[] = [
    `🛒 <b>${escapeHtml(snap.storeName)} — ${escapeHtml(labelMap[cleanCat] || 'Catalog')}</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `Showing <b>${slice.length}</b> of <b>${filtered.length}</b> items  ·  Page ${safePage + 1}/${totalPages}`,
    '',
  ];
  if (slice.length === 0) {
    lines.push('<i>No products in this category right now. Try another filter below.</i>');
  } else {
    for (const p of slice) {
      const inr = formatInrFromPkr(p.pricePkr, snap.pkrPerInrRate);
      const origInr = formatInrFromPkr(p.originalPricePkr, snap.pkrPerInrRate);
      const icon = p.isFree ? '🆓' : isHotOrVipProduct(p) ? '🔥' : '📦';
      const badge = !p.isFree && p.discountBadge ? ` <b>[${escapeHtml(p.discountBadge)}]</b>` : '';
      const priceLine = p.isFree
        ? `<b>FREE</b> (₹0)`
        : `${origInr > inr ? `<s>₹${origInr}</s> ` : ''}<b>₹${inr.toLocaleString('en-IN')}</b> · Rs ${p.pricePkr.toLocaleString('en-PK')} · $${p.priceUsdt.toFixed(2)}`;
      lines.push(
        `${icon} <b>${escapeHtml(p.title)}</b> <i>(${escapeHtml(p.format)})</i>${badge}`,
        `     └ ${priceLine}`
      );
    }
  }

  const keyboard: TgInlineButton[][] = [
    [
      { text: cleanCat === 'ALL' ? '• All •' : 'All', callback_data: 'cat:ALL:0' },
      { text: cleanCat === 'HTML' ? '• HTML •' : 'HTML', callback_data: 'cat:HTML:0' },
      { text: cleanCat === 'APK' ? '• APK •' : 'APK', callback_data: 'cat:APK:0' },
    ],
    [
      { text: cleanCat === 'VIDEO' ? '• Video •' : 'Video', callback_data: 'cat:VIDEO:0' },
      { text: cleanCat === 'PDF' ? '• PDF •' : 'PDF', callback_data: 'cat:PDF:0' },
      { text: cleanCat === 'FREE' ? '• Free •' : 'Free', callback_data: 'cat:FREE:0' },
    ],
  ];

  for (const p of slice) {
    const k = getOrAssignProdKey(p.id);
    const inr = formatInrFromPkr(p.pricePkr, snap.pkrPerInrRate);
    const shortTitle = p.title.length > 26 ? `${p.title.slice(0, 25)}…` : p.title;
    const badge = p.isFree ? '🆓 ' : isHotOrVipProduct(p) ? '🔥 ' : '📦 ';
    const priceSuffix = p.isFree ? 'FREE' : `₹${inr}`;
    keyboard.push([
      { text: `${badge}${shortTitle} · ${priceSuffix}`, callback_data: `prod:${k}` },
    ]);
  }

  if (totalPages > 1) {
    const navRow: TgInlineButton[] = [];
    if (safePage > 0) {
      navRow.push({ text: '◀ Prev', callback_data: `cat:${cleanCat}:${safePage - 1}` });
    }
    if (safePage + 1 < totalPages) {
      navRow.push({ text: 'Next ▶', callback_data: `cat:${cleanCat}:${safePage + 1}` });
    }
    if (navRow.length > 0) keyboard.push(navRow);
  }

  keyboard.push([
    { text: '🏠 Main Menu', callback_data: 'menu' },
    { text: '🛍️ Open Store', url: sanitizeTelegramTargetUrl(telegramState.config.targetUrl) || snap.publicSiteUrl },
  ]);

  return { text: lines.join('\n'), keyboard };
}

function buildOffersView(snap: LiveStoreSnapshot): {
  text: string;
  keyboard: TgInlineButton[][];
} {
  const hot = snap.products.filter(isHotOrVipProduct).slice(0, 8);
  const lines: string[] = [
    `🔥 <b>${escapeHtml(snap.storeName)} — VIP &amp; Hot Deals</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    '',
  ];
  if (snap.liveOfferEnabled && snap.liveOfferText) {
    lines.push(`⚡ <b>${escapeHtml(snap.liveOfferText)}</b>`, '');
  }
  if (snap.bundleEnabled && snap.bundleDiscountPercent > 0) {
    lines.push(
      `🎁 <b>Combo Offer:</b> Buy ${snap.bundleMinItems}+ items &amp; save <b>${snap.bundleDiscountPercent}%</b> automatically!`,
      ''
    );
  }
  if (hot.length === 0) {
    lines.push('<i>Explore All Products for the latest releases.</i>');
  } else {
    for (const p of hot) {
      const inr = formatInrFromPkr(p.pricePkr, snap.pkrPerInrRate);
      const origInr = formatInrFromPkr(p.originalPricePkr, snap.pkrPerInrRate);
      const tag = p.discountBadge || p.offerTag || 'HOT';
      lines.push(
        `🔥 <b>${escapeHtml(p.title)}</b> — <i>${escapeHtml(tag)}</i>`,
        `     └ ${origInr > inr ? `<s>₹${origInr}</s> ` : ''}<b>₹${inr}</b> · Rs ${p.pricePkr} · $${p.priceUsdt.toFixed(2)}`
      );
    }
  }
  const keyboard: TgInlineButton[][] = hot.map((p) => {
    const k = getOrAssignProdKey(p.id);
    const inr = formatInrFromPkr(p.pricePkr, snap.pkrPerInrRate);
    const shortTitle = p.title.length > 26 ? `${p.title.slice(0, 25)}…` : p.title;
    return [{ text: `🔥 ${shortTitle} · ₹${inr}`, callback_data: `prod:${k}` }];
  });
  keyboard.push([
    { text: '🛒 All Products', callback_data: 'cat:ALL:0' },
    { text: '🏠 Main Menu', callback_data: 'menu' },
  ]);
  return { text: lines.join('\n'), keyboard };
}

function buildProductDetailView(
  snap: LiveStoreSnapshot,
  product: LiveStoreProduct
): { text: string; keyboard: TgInlineButton[][] } {
  const k = getOrAssignProdKey(product.id);
  const inr = formatInrFromPkr(product.pricePkr, snap.pkrPerInrRate);
  const origInr = formatInrFromPkr(product.originalPricePkr, snap.pkrPerInrRate);
  const tags = [
    isHotOrVipProduct(product) ? '🔥 HOT' : '',
    product.discountBadge,
    product.offerTag,
  ].filter(Boolean);

  const lines: string[] = [
    `${tags.length ? `<i>${escapeHtml(tags.join(' · '))}</i>\n` : ''}<b>${escapeHtml(product.title)}</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `📁 <b>Type:</b> ${escapeHtml(product.format)}${product.fileSize ? `  ·  <b>Size:</b> ${escapeHtml(product.fileSize)}` : ''}`,
    '',
  ];

  if (product.isFree) {
    lines.push(`💰 <b>Price:</b> <b>FREE</b> (₹0 / Rs 0 / $0)`);
  } else {
    lines.push(
      `💰 <b>INR:</b> ${origInr > inr ? `<s>₹${origInr.toLocaleString('en-IN')}</s> → ` : ''}<b>₹${inr.toLocaleString('en-IN')}</b>`,
      `💰 <b>PKR:</b> ${product.originalPricePkr > product.pricePkr ? `<s>Rs ${product.originalPricePkr.toLocaleString('en-PK')}</s> → ` : ''}<b>Rs ${product.pricePkr.toLocaleString('en-PK')}</b>`,
      `💰 <b>USDT:</b> <b>$${product.priceUsdt.toFixed(2)}</b>`
    );
  }

  if (product.subtitle) lines.push('', `<i>${escapeHtml(product.subtitle)}</i>`);
  if (product.description && product.description !== product.subtitle) {
    lines.push('', escapeHtml(product.description.slice(0, 650)));
  }
  if (product.bonusNote) lines.push('', `🎁 <b>Bonus:</b> ${escapeHtml(product.bonusNote)}`);
  if (product.deliveryNote) lines.push(`⚡ <b>Delivery:</b> ${escapeHtml(product.deliveryNote)}`);
  if (!product.isFree && snap.bundleEnabled && snap.bundleDiscountPercent > 0) {
    lines.push(
      `🛍️ <b>Combo Deal:</b> Buy ${snap.bundleMinItems}+ items &amp; get ${snap.bundleDiscountPercent}% OFF`
    );
  }

  const productShareUrl = appendStoreQueryParams(
    snap.publicSiteUrl || telegramState.config.targetUrl,
    { p: product.id }
  );
  const miniAppProductUrl = `${resolveLiveMiniAppBaseUrl()}/?p=${encodeURIComponent(product.id)}`;

  const keyboard: TgInlineButton[][] = [];
  if (product.isFree && product.freeDownloadUrl) {
    keyboard.push([{ text: '⬇️ Download FREE File', url: product.freeDownloadUrl }]);
  } else if (!product.isFree) {
    keyboard.push([
      { text: `💳 Buy Now — ₹${inr} / Rs ${product.pricePkr}`, callback_data: `buy:${k}` },
    ]);
    keyboard.push([
      { text: '➕ Add to Cart', callback_data: `cartadd:${k}` },
      { text: '🛍️ View Cart', callback_data: 'cart:view' },
    ]);
  }
  if (product.demoVideoUrl) {
    keyboard.push([{ text: '▶️ Watch Demo Video', url: product.demoVideoUrl }]);
  }
  keyboard.push([
    { text: '📱 Open in Mini Store', web_app: { url: miniAppProductUrl } },
    { text: '🌐 Web Page', url: productShareUrl },
  ]);
  keyboard.push([
    { text: '🔙 Back to Store', callback_data: 'cat:ALL:0' },
    { text: '🏠 Menu', callback_data: 'menu' },
  ]);
  return { text: lines.join('\n'), keyboard };
}

function getCartPricingSummary(
  snap: LiveStoreSnapshot,
  chatId: number
): {
  items: Array<{ product: LiveStoreProduct; quantity: number }>;
  paidQty: number;
  basePkr: number;
  baseUsdt: number;
  bundlePercent: number;
  finalInr: number;
  finalPkr: number;
  finalUsdt: number;
  titleSummary: string;
} {
  const sub = telegramState.subscribers.get(chatId);
  const rawCart = sub?.cart || [];
  const items: Array<{ product: LiveStoreProduct; quantity: number }> = [];
  for (const row of rawCart) {
    const prod = snap.products.find((p) => p.id === row.productId);
    if (prod) {
      items.push({ product: prod, quantity: Math.max(1, Math.min(20, row.quantity || 1)) });
    }
  }
  let basePkr = 0;
  let baseUsdt = 0;
  let paidQty = 0;
  for (const it of items) {
    basePkr += it.product.pricePkr * it.quantity;
    const unitUsdt =
      it.product.priceUsdt > 0
        ? it.product.priceUsdt
        : snap.pkrPerUsdtRate > 0
        ? it.product.pricePkr / snap.pkrPerUsdtRate
        : 0;
    baseUsdt += unitUsdt * it.quantity;
    if (!it.product.isFree && it.product.pricePkr > 0) {
      paidQty += it.quantity;
    }
  }
  const bundlePercent =
    snap.bundleEnabled &&
    snap.bundleDiscountPercent > 0 &&
    paidQty >= Math.max(2, snap.bundleMinItems)
      ? Math.min(90, snap.bundleDiscountPercent)
      : 0;
  const factor = 1 - bundlePercent / 100;
  const finalPkr = bundlePercent > 0 ? Math.max(1, Math.round(basePkr * factor)) : Math.round(basePkr);
  const finalInr = formatInrFromPkr(finalPkr, snap.pkrPerInrRate);
  const finalUsdt =
    bundlePercent > 0
      ? Math.max(0.01, Math.round(baseUsdt * factor * 100) / 100)
      : Math.round(baseUsdt * 100) / 100;
  const titleSummary =
    items.length === 1
      ? items[0].quantity > 1
        ? `${items[0].product.title} x${items[0].quantity}`
        : items[0].product.title
      : items.map((it) => `${it.product.title} x${it.quantity}`).join(', ').slice(0, 120);

  return {
    items,
    paidQty,
    basePkr: Math.round(basePkr),
    baseUsdt: Math.round(baseUsdt * 100) / 100,
    bundlePercent,
    finalInr,
    finalPkr,
    finalUsdt,
    titleSummary,
  };
}

function buildCartView(
  snap: LiveStoreSnapshot,
  chatId: number
): { text: string; keyboard: TgInlineButton[][] } {
  const c = getCartPricingSummary(snap, chatId);
  const lines: string[] = [
    `🛍️ <b>My Cart — ${escapeHtml(snap.storeName)}</b>`,
    `━━━━━━━━━━━━━━━━━━`,
  ];
  const keyboard: TgInlineButton[][] = [];

  if (c.items.length === 0) {
    lines.push('', '<i>Your cart is empty. Add products from the store to check out together!</i>');
    keyboard.push([
      { text: `🛒 Browse Store (${snap.products.length})`, callback_data: 'cat:ALL:0' },
      { text: '🏠 Main Menu', callback_data: 'menu' },
    ]);
    return { text: lines.join('\n'), keyboard };
  }

  lines.push('');
  for (const it of c.items) {
    const k = getOrAssignProdKey(it.product.id);
    const lineInr = formatInrFromPkr(it.product.pricePkr * it.quantity, snap.pkrPerInrRate);
    lines.push(
      `• <b>${escapeHtml(it.product.title)}</b> ×${it.quantity}`,
      `   └ ₹${lineInr} · Rs ${it.product.pricePkr * it.quantity} · $${(it.product.priceUsdt * it.quantity).toFixed(2)}`
    );
    keyboard.push([
      { text: `❌ Remove: ${it.product.title.slice(0, 24)}`, callback_data: `cartrm:${k}` },
    ]);
  }
  lines.push('');
  if (c.bundlePercent > 0) {
    lines.push(`🎁 <b>Bundle Discount Applied:</b> <b>${c.bundlePercent}% OFF!</b>`);
  } else if (snap.bundleEnabled && snap.bundleDiscountPercent > 0 && c.paidQty < snap.bundleMinItems) {
    lines.push(
      `💡 <i>Add ${snap.bundleMinItems - c.paidQty} more item(s) to unlock ${snap.bundleDiscountPercent}% combo discount!</i>`
    );
  }
  lines.push(
    `💰 <b>Total INR:</b> <b>₹${c.finalInr.toLocaleString('en-IN')}</b>`,
    `💰 <b>Total PKR:</b> <b>Rs ${c.finalPkr.toLocaleString('en-PK')}</b>`,
    `💰 <b>Total USDT:</b> <b>$${c.finalUsdt.toFixed(2)}</b>`
  );
  keyboard.unshift([
    { text: `💳 Checkout Cart — ₹${c.finalInr}`, callback_data: 'buy:CART' },
  ]);
  keyboard.push([
    { text: '🧹 Clear Cart', callback_data: 'cart:clear' },
    { text: '🛒 Add More', callback_data: 'cat:ALL:0' },
  ]);
  keyboard.push([{ text: '🏠 Main Menu', callback_data: 'menu' }]);
  return { text: lines.join('\n'), keyboard };
}

function buildSearchResultsView(
  snap: LiveStoreSnapshot,
  query: string
): { text: string; keyboard: TgInlineButton[][] } {
  const q = query.trim().toLowerCase();
  const matches = snap.products.filter(
    (p) =>
      p.title.toLowerCase().includes(q) ||
      p.subtitle.toLowerCase().includes(q) ||
      p.format.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q)
  );
  const lines: string[] = [
    `🔎 <b>Search: "${escapeHtml(query.trim())}"</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `Found <b>${matches.length}</b> matching product${matches.length === 1 ? '' : 's'}.`,
    '',
  ];
  const keyboard: TgInlineButton[][] = [];
  if (matches.length === 0) {
    lines.push('<i>No matches found. Try searching for "Wingo", "APK", "HTML", "PDF", or "Free".</i>');
  } else {
    for (const p of matches.slice(0, 8)) {
      const k = getOrAssignProdKey(p.id);
      const inr = formatInrFromPkr(p.pricePkr, snap.pkrPerInrRate);
      lines.push(
        `${p.isFree ? '🆓' : '📦'} <b>${escapeHtml(p.title)}</b> — ${p.isFree ? '<b>FREE</b>' : `<b>₹${inr}</b> · Rs ${p.pricePkr}`}`
      );
      keyboard.push([
        {
          text: `${p.isFree ? '🆓' : '📦'} ${p.title.slice(0, 26)} · ${p.isFree ? 'FREE' : `₹${inr}`}`,
          callback_data: `prod:${k}`,
        },
      ]);
    }
  }
  keyboard.push([
    { text: '🔎 Search Again', callback_data: 'search' },
    { text: '🏠 Main Menu', callback_data: 'menu' },
  ]);
  return { text: lines.join('\n'), keyboard };
}

function computeDiscountedPricing(
  snap: LiveStoreSnapshot,
  basePkr: number,
  baseUsdt: number,
  bundlePercent: number,
  couponPercent?: number
): {
  bestPercent: number;
  discountType: 'bundle' | 'coupon' | 'none';
  finalInr: number;
  finalPkr: number;
  finalUsdt: number;
} {
  const bPct = Math.max(0, Math.min(90, bundlePercent || 0));
  const cPct = Math.max(0, Math.min(90, couponPercent || 0));
  const bestPercent = Math.max(bPct, cPct);
  const discountType: 'bundle' | 'coupon' | 'none' =
    bestPercent <= 0 ? 'none' : bPct >= cPct ? 'bundle' : 'coupon';
  const factor = 1 - bestPercent / 100;
  const finalPkr =
    bestPercent > 0 ? Math.max(1, Math.round(basePkr * factor)) : Math.round(basePkr);
  const finalInr = formatInrFromPkr(finalPkr, snap.pkrPerInrRate);
  const finalUsdt =
    bestPercent > 0
      ? Math.max(0.01, Math.round(baseUsdt * factor * 100) / 100)
      : Math.round(baseUsdt * 100) / 100;
  return { bestPercent, discountType, finalInr, finalPkr, finalUsdt };
}

function buildBuyMethodView(
  snap: LiveStoreSnapshot,
  title: string,
  productKey: string,
  pricing: { finalInr: number; finalPkr: number; finalUsdt: number; bundlePercent?: number },
  productIdForUrl?: string
): { text: string; keyboard: TgInlineButton[][] } {
  const productUrl = productIdForUrl
    ? appendStoreQueryParams(snap.publicSiteUrl || telegramState.config.targetUrl, {
        p: productIdForUrl,
      })
    : sanitizeTelegramTargetUrl(telegramState.config.targetUrl) || snap.publicSiteUrl;
  const miniAppUrl = productIdForUrl
    ? `${resolveLiveMiniAppBaseUrl()}/?p=${encodeURIComponent(productIdForUrl)}`
    : resolveLiveMiniAppBaseUrl();

  const lines = [
    `💳 <b>Checkout — ${escapeHtml(title)}</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    pricing.bundlePercent && pricing.bundlePercent > 0
      ? `🎁 <b>Bundle Discount:</b> ${pricing.bundlePercent}% OFF applied!`
      : '',
    `Select your payment method to receive the <b>QR code + Save file</b>:`,
    '',
    `• <b>PhonePe / UPI (India):</b> ₹${pricing.finalInr.toLocaleString('en-IN')} INR`,
    `• <b>NayaPay (Pakistan):</b> Rs ${pricing.finalPkr.toLocaleString('en-PK')} PKR`,
    `• <b>USDT (Worldwide):</b> $${pricing.finalUsdt.toFixed(2)} USDT`,
    '',
    `<i>After paying, send your TID/UTR text OR payment screenshot photo right in this chat!</i>`,
  ].filter((l) => l !== '' || true);

  const keyboard: TgInlineButton[][] = [
    [{ text: `🇮🇳 PhonePe / UPI QR (₹${pricing.finalInr})`, callback_data: `pay:${productKey}:i` }],
    [{ text: `🇵🇰 NayaPay QR (Rs ${pricing.finalPkr})`, callback_data: `pay:${productKey}:p` }],
    [{ text: `🌐 USDT QR ($${pricing.finalUsdt.toFixed(2)})`, callback_data: `pay:${productKey}:u` }],
    [
      { text: '📱 Mini Store Checkout', web_app: { url: miniAppUrl } },
      { text: '🌐 Web Page', url: productUrl },
    ],
    [
      {
        text: productKey === 'CART' ? '🔙 My Cart' : '🔙 Product',
        callback_data: productKey === 'CART' ? 'cart:view' : `prod:${productKey}`,
      },
      { text: '🏠 Menu', callback_data: 'menu' },
    ],
  ];
  return { text: lines.join('\n'), keyboard };
}

function buildPayDetailsView(
  snap: LiveStoreSnapshot,
  pending: TelegramPendingPayment,
  productIdForUrl?: string
): {
  method: 'PhonePe' | 'NayaPay' | 'USDT';
  methodCode: 'i' | 'p' | 'u';
  amountLabel: string;
  captionHtml: string;
  copyText: string;
  keyboard: TgInlineButton[][];
} {
  const method = pending.method;
  const methodCode: 'i' | 'p' | 'u' =
    method === 'NayaPay' ? 'p' : method === 'USDT' ? 'u' : 'i';
  const amountLabel =
    method === 'NayaPay'
      ? `Rs ${pending.finalPkr.toLocaleString('en-PK')} PKR`
      : method === 'USDT'
      ? `$${pending.finalUsdt.toFixed(2)} USDT`
      : `₹${pending.finalInr.toLocaleString('en-IN')} INR`;

  const lines: string[] = [
    `💳 <b>${method} Payment — Scan QR &amp; Pay</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `📦 <b>Item:</b> ${escapeHtml(pending.productTitle.slice(0, 120))}`,
    `💰 <b>Exact Amount:</b> <code>${escapeHtml(amountLabel)}</code>`,
  ];
  if (pending.couponCode && pending.couponPercent) {
    lines.push(
      `🎟️ <b>Coupon:</b> <code>${escapeHtml(pending.couponCode)}</code> (<b>${pending.couponPercent}% OFF</b>)`
    );
  } else if (pending.bundlePercent > 0) {
    lines.push(`🎁 <b>Bundle Discount:</b> <b>${pending.bundlePercent}% OFF</b>`);
  }
  lines.push('');

  const copyParts: string[] = [
    `📋 ${method} Payment Details`,
    `Item: ${pending.productTitle}`,
    `Amount: ${amountLabel}`,
  ];

  if (method === 'PhonePe') {
    lines.push(
      `👤 <b>Name:</b> ${escapeHtml(snap.phonepeTitle || DEFAULT_PHONEPE_TITLE)}`,
      `📲 <b>UPI ID (tap to copy):</b>\n<code>${escapeHtml(snap.phonepeUpiId || 'See QR Above')}</code>`
    );
    copyParts.push(`Name: ${snap.phonepeTitle || DEFAULT_PHONEPE_TITLE}`);
    if (snap.phonepeUpiId) copyParts.push(`UPI ID: ${snap.phonepeUpiId}`);
  } else if (method === 'NayaPay') {
    lines.push(`👤 <b>Title:</b> ${escapeHtml(snap.nayapayTitle || DEFAULT_NAYAPAY_TITLE)}`);
    copyParts.push(`Title: ${snap.nayapayTitle || DEFAULT_NAYAPAY_TITLE}`);
    if (isMeaningfulPaymentNumber(snap.nayapayNumber)) {
      lines.push(`📲 <b>Number (tap to copy):</b>\n<code>${escapeHtml(snap.nayapayNumber)}</code>`);
      copyParts.push(`Number: ${snap.nayapayNumber}`);
    } else {
      lines.push(`📷 <b>Pay via QR:</b> <i>Scan the QR code above in NayaPay / Raast app</i>`);
    }
  } else {
    lines.push(
      `🌐 <b>Network:</b> <b>${escapeHtml(snap.usdtNetwork || DEFAULT_USDT_NETWORK)}</b>`,
      `🔑 <b>Wallet (tap to copy):</b>\n<code>${escapeHtml(snap.usdtAddress || DEFAULT_USDT_ADDRESS)}</code>`
    );
    copyParts.push(`Network: ${snap.usdtNetwork || DEFAULT_USDT_NETWORK}`);
    copyParts.push(`Wallet: ${snap.usdtAddress || DEFAULT_USDT_ADDRESS}`);
  }

  lines.push(
    '',
    `✅ <b>After paying:</b> Reply here with your <b>TID / UTR</b> OR send your <b>Payment Screenshot photo</b>!`
  );

  const supportUrl = toSafeTelegramUrl(snap.supportTelegramSupport || snap.supportTelegram);
  const miniAppUrl = productIdForUrl
    ? `${resolveLiveMiniAppBaseUrl()}/?p=${encodeURIComponent(productIdForUrl)}`
    : resolveLiveMiniAppBaseUrl();

  const keyboard: TgInlineButton[][] = [
    [
      { text: '💾 Save QR Code (File)', callback_data: `qrsave:${methodCode}` },
      { text: '📋 Copy Details', callback_data: `copyinfo:${pending.productKey}:${methodCode}` },
    ],
    [
      { text: pending.couponCode ? `🎟️ Coupon: ${pending.couponCode}` : '🎟️ Apply Coupon', callback_data: `coupon:${pending.productKey}:${methodCode}` },
      { text: '📱 Mini Store', web_app: { url: miniAppUrl } },
    ],
  ];
  if (supportUrl) {
    keyboard.push([{ text: '💬 Send Proof to Support', url: supportUrl }]);
  }
  keyboard.push([
    { text: '🔙 Change Method', callback_data: `buy:${pending.productKey}` },
    { text: '🏠 Menu', callback_data: 'menu' },
  ]);

  return {
    method,
    methodCode,
    amountLabel,
    captionHtml: lines.join('\n'),
    copyText: copyParts.join('\n'),
    keyboard,
  };
}

function buildStandaloneQrCaption(
  snap: LiveStoreSnapshot,
  method: 'PhonePe' | 'NayaPay' | 'USDT'
): { captionHtml: string; methodCode: 'i' | 'p' | 'u'; copyText: string } {
  const methodCode: 'i' | 'p' | 'u' =
    method === 'NayaPay' ? 'p' : method === 'USDT' ? 'u' : 'i';
  const lines = [
    `📷 <b>${method} Official Payment QR — ${escapeHtml(snap.storeName)}</b>`,
    `━━━━━━━━━━━━━━━━━━`,
  ];
  const copyParts = [`${snap.storeName} — ${method}`];
  if (method === 'PhonePe') {
    lines.push(
      `🇮🇳 <b>PhonePe / UPI (India)</b>`,
      `👤 <b>Name:</b> ${escapeHtml(snap.phonepeTitle || DEFAULT_PHONEPE_TITLE)}`,
      `📲 <b>UPI ID (tap to copy):</b>\n<code>${escapeHtml(snap.phonepeUpiId || 'Scan QR above')}</code>`
    );
    copyParts.push(snap.phonepeTitle || DEFAULT_PHONEPE_TITLE);
    if (snap.phonepeUpiId) copyParts.push(snap.phonepeUpiId);
  } else if (method === 'NayaPay') {
    lines.push(
      `🇵🇰 <b>NayaPay (Pakistan)</b>`,
      `👤 <b>Title:</b> ${escapeHtml(snap.nayapayTitle || DEFAULT_NAYAPAY_TITLE)}`
    );
    copyParts.push(snap.nayapayTitle || DEFAULT_NAYAPAY_TITLE);
    if (isMeaningfulPaymentNumber(snap.nayapayNumber)) {
      lines.push(`📲 <b>Number (tap to copy):</b>\n<code>${escapeHtml(snap.nayapayNumber)}</code>`);
      copyParts.push(snap.nayapayNumber);
    } else {
      lines.push(`📷 <i>Scan the QR code above in NayaPay / Raast / JazzCash / Easypaisa</i>`);
    }
  } else {
    lines.push(
      `🌐 <b>USDT (Worldwide)</b>`,
      `🔗 <b>Network:</b> <b>${escapeHtml(snap.usdtNetwork || DEFAULT_USDT_NETWORK)}</b>`,
      `🔑 <b>Wallet (tap to copy):</b>\n<code>${escapeHtml(snap.usdtAddress || DEFAULT_USDT_ADDRESS)}</code>`
    );
    copyParts.push(`Network: ${snap.usdtNetwork || DEFAULT_USDT_NETWORK}`);
    copyParts.push(snap.usdtAddress || DEFAULT_USDT_ADDRESS);
  }
  lines.push('', `<i>Tap "Save QR Code (File)" below to download and save it to your gallery!</i>`);
  return { captionHtml: lines.join('\n'), methodCode, copyText: copyParts.join('\n') };
}

function buildAccountView(
  snap: LiveStoreSnapshot,
  chatId: number
): { text: string; keyboard: TgInlineButton[][] } {
  const sub = telegramState.subscribers.get(chatId);
  const myInquiries = telegramState.inquiries.filter((i) => i.chatId === String(chatId)).slice(0, 5);
  const lines: string[] = [
    `👤 <b>My Account — ${escapeHtml(snap.storeName)}</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `🙋 <b>Name:</b> ${escapeHtml(sub?.firstName || 'Member')}`,
    sub?.username ? `🔖 <b>Telegram:</b> @${escapeHtml(sub.username)}` : '',
    `🆔 <b>Telegram UID:</b> <code>${chatId}</code>`,
    `🔗 <b>Store Account:</b> ${sub?.linkedStoreAccount ? `<code>${escapeHtml(sub.linkedStoreAccount)}</code>` : '<i>Not linked yet</i>'}`,
    `🎁 <b>Bot Invites:</b> <b>${sub?.botReferralsCount || 0}</b> / ${snap.rewardRequiredInvites}`,
    '',
    `🧾 <b>My Recent Bot Orders (${myInquiries.length})</b>`,
  ].filter((l) => l !== '');
  if (myInquiries.length === 0) {
    lines.push('<i>No Telegram TID orders submitted yet.</i>');
  } else {
    for (const o of myInquiries) {
      lines.push(
        `• <code>${escapeHtml(o.id)}</code> — ${escapeHtml(o.productTitle)} (${escapeHtml(o.amountLabel)})`
      );
    }
  }
  const keyboard: TgInlineButton[][] = [
    [
      { text: sub?.linkedStoreAccount ? '✏️ Update Linked Account' : '🔗 Link Store Account', callback_data: 'linkacct' },
    ],
    [
      { text: '📱 Open Full Login (Mini App)', web_app: { url: `${resolveLiveMiniAppBaseUrl()}/#profile` } },
    ],
    [
      { text: '🛒 Browse Store', callback_data: 'cat:ALL:0' },
      { text: '🏠 Menu', callback_data: 'menu' },
    ],
  ];
  return { text: lines.join('\n'), keyboard };
}

function buildReferralView(
  snap: LiveStoreSnapshot,
  chatId: number
): { text: string; keyboard: TgInlineButton[][] } {
  const sub = telegramState.subscribers.get(chatId);
  const botCount = sub?.botReferralsCount || 0;
  const botUser = telegramState.botUsername;
  const botInviteUrl = botUser
    ? `https://t.me/${botUser}?start=tg_${chatId}`
    : '';
  const shareUrl = botInviteUrl
    ? `https://t.me/share/url?url=${encodeURIComponent(
        botInviteUrl
      )}&text=${encodeURIComponent(
        `Join ${snap.storeName} for verified predictors, HTML tools, APKs & PDFs!`
      )}`
    : '';

  const lines: string[] = [
    `🎁 <b>${escapeHtml(snap.storeName)} — Free Predictor Program</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `🔥 Invite <b>${snap.rewardRequiredInvites} Friends</b> &amp; when <b>${snap.rewardRequiredBuyers} Buy</b> → Get ANY Predictor <b>FREE!</b>`,
    `💰 Plus earn <b>${snap.commissionPercent}% commission</b> on every verified order.`,
    '',
    `📊 <b>Your Bot Invites:</b> <b>${botCount}</b> / ${snap.rewardRequiredInvites}`,
    `🆔 <b>Your UID:</b> <code>${chatId}</code>`,
    '',
    `<i>Open Wallet in the store for lifetime automatic team tracking &amp; free predictor unlock!</i>`,
  ];
  const keyboard: TgInlineButton[][] = [];
  if (shareUrl) {
    keyboard.push([{ text: '📤 Share My Invite Link', url: shareUrl }]);
  }
  keyboard.push([
    { text: '📱 Open Wallet & UID', web_app: { url: `${resolveLiveMiniAppBaseUrl()}/#wallet` } },
    {
      text: '🛍️ Web Store',
      url: sanitizeTelegramTargetUrl(telegramState.config.targetUrl) || snap.publicSiteUrl,
    },
  ]);
  keyboard.push([{ text: '🏠 Main Menu', callback_data: 'menu' }]);
  return { text: lines.join('\n'), keyboard };
}

function buildPaymentsInfoView(snap: LiveStoreSnapshot): {
  text: string;
  keyboard: TgInlineButton[][];
} {
  const npDisplay = isMeaningfulPaymentNumber(snap.nayapayNumber)
    ? `<code>${escapeHtml(snap.nayapayNumber)}</code>`
    : '<i>Tap NayaPay QR button below to view &amp; save QR</i>';
  const lines = [
    `💳 <b>${escapeHtml(snap.storeName)} — Payment Methods &amp; QR</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `🇮🇳 <b>PhonePe / UPI (India)</b>`,
    `   Name: ${escapeHtml(snap.phonepeTitle || DEFAULT_PHONEPE_TITLE)}`,
    `   UPI: <code>${escapeHtml(snap.phonepeUpiId || DEFAULT_PHONEPE_UPI)}</code>`,
    '',
    `🇵🇰 <b>NayaPay (Pakistan)</b>`,
    `   Title: ${escapeHtml(snap.nayapayTitle || DEFAULT_NAYAPAY_TITLE)}`,
    `   Account: ${npDisplay}`,
    '',
    `🌐 <b>USDT (Worldwide)</b>`,
    `   Network: <b>${escapeHtml(snap.usdtNetwork || DEFAULT_USDT_NETWORK)}</b>`,
    `   Address: <code>${escapeHtml(snap.usdtAddress || DEFAULT_USDT_ADDRESS)}</code>`,
    '',
    `💱 <b>Rates:</b> 1 INR ≈ ${snap.pkrPerInrRate} PKR  ·  1 USDT ≈ ${snap.pkrPerUsdtRate} PKR`,
    '',
    `<i>Tap any QR button below to view &amp; save the official QR code to your gallery:</i>`,
  ];
  return {
    text: lines.join('\n'),
    keyboard: [
      [
        { text: '🇮🇳 PhonePe QR', callback_data: 'payqr:i' },
        { text: '🇵🇰 NayaPay QR', callback_data: 'payqr:p' },
        { text: '🌐 USDT QR', callback_data: 'payqr:u' },
      ],
      [
        { text: '💾 Save PhonePe', callback_data: 'qrsave:i' },
        { text: '💾 Save NayaPay', callback_data: 'qrsave:p' },
        { text: '💾 Save USDT', callback_data: 'qrsave:u' },
      ],
      [
        { text: '🛒 Browse Products', callback_data: 'cat:ALL:0' },
        { text: '🏠 Main Menu', callback_data: 'menu' },
      ],
    ],
  };
}

function buildFaqView(snap: LiveStoreSnapshot): {
  text: string;
  keyboard: TgInlineButton[][];
} {
  const lines = [
    `❓ <b>${escapeHtml(snap.storeName)} — FAQ &amp; Support</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `<b>1. How fast is delivery?</b>`,
    `Free files unlock instantly. Paid files unlock right after admin verifies your payment TID/UTR.`,
    '',
    `<b>2. Which payments are accepted?</b>`,
    `PhonePe / UPI (INR), NayaPay (PKR), and USDT worldwide.`,
    '',
    `<b>3. How do I get a FREE Predictor?</b>`,
    `Invite ${snap.rewardRequiredInvites} friends via your link. When ${snap.rewardRequiredBuyers} buy, a predictor is unlocked FREE automatically!`,
    '',
    `<b>4. Are demo videos available?</b>`,
    `Yes! Open any product in Browse Store — items with demos show a Watch Demo Video button.`,
  ];
  const keyboard: TgInlineButton[][] = [];
  const tgSup = toSafeTelegramUrl(snap.supportTelegramSupport || snap.supportTelegram);
  const waSup = toSafeWhatsAppUrl(snap.supportWhatsApp || snap.supportPhone);
  const supRow: TgInlineButton[] = [];
  if (tgSup) supRow.push({ text: '💬 Telegram Support', url: tgSup });
  if (waSup) supRow.push({ text: '📱 WhatsApp Support', url: waSup });
  if (supRow.length > 0) keyboard.push(supRow);
  keyboard.push([
    { text: '🛒 Browse Store', callback_data: 'cat:ALL:0' },
    { text: '🏠 Main Menu', callback_data: 'menu' },
  ]);
  return { text: lines.join('\n'), keyboard };
}

function buildOwnerAdminHomeView(snap: LiveStoreSnapshot): {
  text: string;
  keyboard: TgInlineButton[][];
} {
  const adminMiniAppUrl = `${resolveLiveMiniAppBaseUrl()}/#admin`;
  const sourceLabel =
    snap.catalogSource === 'firestore' ? 'Live Cloud Firestore' : 'Starter Sync';
  const lines = [
    `🛡️ <b>Admin Panel — ${escapeHtml(snap.storeName)}</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `🟢 <b>Bot Status:</b> ${telegramState.config.enabled ? 'LIVE & Auto-Sending' : 'Paused'}`,
    `📦 <b>Products Synced:</b> <b>${snap.products.length}</b> (<i>${sourceLabel}</i>)`,
    `👥 <b>Subscribers:</b> <b>${telegramState.subscribers.size}</b>`,
    `🧾 <b>Payment TIDs:</b> <b>${telegramState.inquiries.length}</b>`,
    `📨 <b>Total Messages Sent:</b> <b>${telegramState.totalSent}</b>`,
    `⏱ <b>Auto Interval:</b> Every ${telegramState.config.intervalMinutes} min`,
  ];
  const keyboard: TgInlineButton[][] = [
    [{ text: '🖥️ Open Full Admin Panel', web_app: { url: adminMiniAppUrl } }],
    [
      { text: `📦 Products (${snap.products.length})`, callback_data: 'adm:prods' },
      { text: `🧾 TID Orders (${telegramState.inquiries.length})`, callback_data: 'adm:tids' },
    ],
    [
      { text: '🔄 Refresh Live Sync', callback_data: 'adm:sync' },
      { text: '📢 Broadcast Now', callback_data: 'adm:bcast' },
    ],
    [
      {
        text: telegramState.config.enabled ? '⏸ Pause Auto-Send' : '▶ Resume Auto-Send',
        callback_data: 'adm:toggle',
      },
      { text: '🏠 Store Menu', callback_data: 'menu' },
    ],
  ];
  return { text: lines.join('\n'), keyboard };
}

function buildOwnerAdminProductsView(snap: LiveStoreSnapshot): {
  text: string;
  keyboard: TgInlineButton[][];
} {
  const lines = [
    `📦 <b>Synced Store Products (${snap.products.length})</b>`,
    `<i>Source: ${snap.catalogSource === 'firestore' ? 'Live Cloud Firestore' : 'Starter Catalog'}</i>`,
    `━━━━━━━━━━━━━━━━━━`,
    '',
  ];
  for (const p of snap.products.slice(0, 20)) {
    const inr = formatInrFromPkr(p.pricePkr, snap.pkrPerInrRate);
    lines.push(
      `${p.isFree ? '🆓' : '💎'} <b>${escapeHtml(p.title)}</b> [${escapeHtml(p.format)}]`,
      `     └ ${p.isFree ? 'FREE' : `₹${inr} · Rs ${p.pricePkr} · $${p.priceUsdt.toFixed(2)}`}`
    );
  }
  return {
    text: lines.join('\n'),
    keyboard: [
      [
        { text: '🔄 Force Sync Now', callback_data: 'adm:sync' },
        { text: '🖥️ Edit in Admin Panel', web_app: { url: `${resolveLiveMiniAppBaseUrl()}/#admin` } },
      ],
      [{ text: '🔙 Admin Home', callback_data: 'adm:home' }],
    ],
  };
}

function buildOwnerAdminTidsView(): {
  text: string;
  keyboard: TgInlineButton[][];
} {
  const list = telegramState.inquiries.slice(0, 10);
  const lines = [
    `🧾 <b>Recent Telegram TID Orders (${telegramState.inquiries.length})</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    '',
  ];
  if (list.length === 0) {
    lines.push('<i>No Telegram payment references submitted yet.</i>');
  } else {
    for (const o of list) {
      lines.push(
        `🎫 <b>${escapeHtml(o.id)}</b> — ${escapeHtml(o.firstName)}${o.username ? ` (@${escapeHtml(o.username)})` : ''}`,
        `   📦 ${escapeHtml(o.productTitle)}`,
        `   💳 ${escapeHtml(o.method)} (${escapeHtml(o.amountLabel)}) · TID: <code>${escapeHtml(o.transactionId)}</code>`,
        ''
      );
    }
  }
  return {
    text: lines.join('\n'),
    keyboard: [
      [
        { text: '🖥️ Open Admin Orders', web_app: { url: `${resolveLiveMiniAppBaseUrl()}/#admin` } },
        { text: '🔙 Admin Home', callback_data: 'adm:home' },
      ],
    ],
  };
}

function extractSupportContact(snap: LiveStoreSnapshot): {
  handle: string;
  url: string;
} {
  const candidates = [
    snap.supportTelegramSupport,
    snap.supportTelegram,
    '@WinGoProAdmin',
  ];
  for (const raw of candidates) {
    const cleaned = (raw || '')
      .trim()
      .replace(/^https?:\/\/(?:t\.me|telegram\.me)\//i, '')
      .replace(/^(?:t\.me|telegram\.me)\//i, '')
      .replace(/^@+/, '')
      .split(/[/?#]/)[0];
    if (/^[a-zA-Z0-9_]{4,32}$/.test(cleaned)) {
      return {
        handle: `@${cleaned}`,
        url: `https://t.me/${cleaned}`,
      };
    }
  }
  return {
    handle: '@WinGoProAdmin',
    url: 'https://t.me/WinGoProAdmin',
  };
}

function getPublicWebAppBaseUrl(): string {
  const appUrl = sanitizeTelegramTargetUrl(process.env.APP_URL || '').replace(/\/+$/, '');
  if (!appUrl || !/^https:\/\//i.test(appUrl)) return '';
  if (/ais-dev-|ais-pre-|localhost|127\.0\.0\.1/i.test(appUrl)) return '';
  return appUrl;
}

function getPublishedWebhookBaseUrl(): string {
  const appUrl = getPublicWebAppBaseUrl();
  if (!appUrl) return '';
  return appUrl;
}

function getTelegramWebhookSecret(token: string): string {
  return crypto
    .createHmac('sha256', token)
    .update('expert-store-tg-webhook-v1')
    .digest('hex')
    .slice(0, 32);
}

async function answerTgCallback(
  token: string,
  callbackQueryId: string,
  text?: string,
  showAlert = false
): Promise<void> {
  if (!callbackQueryId) return;
  const payload: Record<string, unknown> = { callback_query_id: callbackQueryId };
  if (text) payload.text = text.slice(0, 190);
  if (showAlert) payload.show_alert = true;
  await callTelegramApi(token, 'answerCallbackQuery', payload, 5000).catch(() => undefined);
}

function verifyAndConsumeAdminLinkCode(candidate: string): boolean {
  const expected = telegramState.adminLinkCode;
  if (!expected || Date.now() > telegramState.adminLinkExpiresAt) {
    return false;
  }
  const cleanCandidate = (candidate || '').trim().toLowerCase();
  const expectedBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  const candidateBuf = Buffer.from(cleanCandidate, 'utf8');
  if (expectedBuf.length !== candidateBuf.length) {
    return false;
  }
  if (!crypto.timingSafeEqual(expectedBuf, candidateBuf)) {
    return false;
  }
  telegramState.adminLinkCode = '';
  telegramState.adminLinkExpiresAt = 0;
  return true;
}

function buildOwnerBotAdminPanelView(): {
  html: string;
  keyboard: TgInlineButton[][];
} {
  const token = getActiveTelegramToken();
  const delivery =
    token && telegramState.webhookClearedForToken === `wh:${token}`
      ? '24/7 Webhook'
      : 'Live Polling';
  const lastBcast = telegramState.lastBroadcastAt
    ? new Date(telegramState.lastBroadcastAt).toLocaleString()
    : 'Abhi tak nahi';
  const storeUrl = sanitizeTelegramTargetUrl(
    telegramState.config.targetUrl || DEFAULT_BLOGGER_STORE_URL
  );
  const publicAppUrl = getPublicWebAppBaseUrl();

  const lines = [
    `🛡️ <b>Expert Store — Owner Admin Panel</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `<i>Ye panel sirf aapko (verified owner) dikhai deta hai — seedha Telegram ke andar bina kisi Gmail login ke.</i>`,
    ``,
    `• <b>Status:</b> ${telegramState.config.enabled ? '🟢 LIVE' : '⏸ Paused'} (${delivery})`,
    `• <b>Subscribers:</b> ${telegramState.subscribers.size}`,
    `• <b>Total Sent:</b> ${telegramState.totalSent}`,
    `• <b>Repeat Every:</b> ${telegramState.config.intervalMinutes} min`,
    `• <b>Last Broadcast:</b> ${escapeHtml(lastBcast)}`,
    `• <b>Store Link:</b> ${escapeHtml(storeUrl)}`,
  ];

  const keyboard: TgInlineButton[][] = [
    [{ text: '📝 Send New Post to All', callback_data: 'adm:post' }],
    [{ text: '📢 Send Store Link Now', callback_data: 'adm:bcast' }],
    [
      { text: '⚙️ Bot Settings', callback_data: 'adm:settings' },
      { text: `👥 Users (${telegramState.subscribers.size})`, callback_data: 'adm:users' },
    ],
    [
      { text: '🔄 Refresh Stats', callback_data: 'adm:home' },
      { text: '👁️ Store Card', callback_data: 'adm:store' },
    ],
  ];

  if (publicAppUrl) {
    keyboard.push([
      { text: '🖥️ Open Full Web Admin', web_app: { url: `${publicAppUrl}/?tgadmin=1` } },
    ]);
  }

  return { html: lines.join('\n'), keyboard };
}

function buildOwnerBotSettingsView(): {
  html: string;
  keyboard: TgInlineButton[][];
} {
  const c = telegramState.config;
  const lines = [
    `⚙️ <b>Bot Settings (Owner Only)</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `• <b>Store Link:</b> ${escapeHtml(c.targetUrl)}`,
    `• <b>Button Text:</b> ${escapeHtml(c.buttonText)}`,
    `• <b>Repeat Every:</b> ${c.intervalMinutes} min`,
    `• <b>Welcome Note:</b> <i>${escapeHtml(c.welcomeMessage.slice(0, 120))}${c.welcomeMessage.length > 120 ? '...' : ''}</i>`,
    `• <b>Repeat Note:</b> <i>${escapeHtml(c.hourlyMessage.slice(0, 120))}${c.hourlyMessage.length > 120 ? '...' : ''}</i>`,
    ``,
    `👇 <i>Jo cheez change karni ho us button ko dabayein:</i>`,
  ];
  const iv = c.intervalMinutes;
  const fmtIv = (m: number, lbl: string) => (iv === m ? `✅ ${lbl}` : lbl);
  const keyboard: TgInlineButton[][] = [
    [
      { text: '🔗 Change Store Link', callback_data: 'adm:edit:url' },
      { text: '🔘 Button Text', callback_data: 'adm:edit:btn' },
    ],
    [
      { text: '👋 Welcome Msg', callback_data: 'adm:edit:welcome' },
      { text: '🔁 Repeat Msg', callback_data: 'adm:edit:hourly' },
    ],
    [
      { text: fmtIv(30, '30m'), callback_data: 'adm:int:30' },
      { text: fmtIv(60, '1h'), callback_data: 'adm:int:60' },
      { text: fmtIv(180, '3h'), callback_data: 'adm:int:180' },
    ],
    [
      { text: fmtIv(360, '6h'), callback_data: 'adm:int:360' },
      { text: fmtIv(720, '12h'), callback_data: 'adm:int:720' },
      { text: fmtIv(1440, '24h'), callback_data: 'adm:int:1440' },
    ],
    [{ text: '🔙 Back to Admin Panel', callback_data: 'adm:home' }],
  ];
  return { html: lines.join('\n'), keyboard };
}

function buildOwnerBotUsersView(): {
  html: string;
  keyboard: TgInlineButton[][];
} {
  const subs = Array.from(telegramState.subscribers.values())
    .sort((a, b) => b.joinedAt - a.joinedAt)
    .slice(0, 20);
  const lines = [
    `👥 <b>Active Bot Subscribers (${telegramState.subscribers.size})</b>`,
    `━━━━━━━━━━━━━━━━━━`,
  ];
  if (subs.length === 0) {
    lines.push(`<i>Abhi tak koi subscriber nahi hai.</i>`);
  } else {
    subs.forEach((s, i) => {
      const handle = s.username ? ` (@${escapeHtml(s.username)})` : '';
      lines.push(`${i + 1}. <b>${escapeHtml(s.firstName)}</b>${handle} — ${s.sendCount} sent`);
    });
    if (telegramState.subscribers.size > subs.length) {
      lines.push('', `<i>+ ${telegramState.subscribers.size - subs.length} more subscribers</i>`);
    }
  }
  const keyboard: TgInlineButton[][] = [
    [
      { text: '🔄 Refresh', callback_data: 'adm:users' },
      { text: '🔙 Admin Panel', callback_data: 'adm:home' },
    ],
  ];
  return { html: lines.join('\n'), keyboard };
}

async function sendTelegramPhotoByFileId(
  token: string,
  chatId: number,
  fileId: string,
  captionHtml: string,
  keyboard?: TgInlineButton[][]
): Promise<{ ok: boolean; blocked: boolean; error?: string }> {
  const safeCaption = captionHtml.trim().slice(0, 1020);
  const trySend = async (caption: string, useHtml: boolean) => {
    const body: Record<string, unknown> = {
      chat_id: chatId,
      photo: fileId,
      caption,
    };
    if (useHtml) body.parse_mode = 'HTML';
    if (keyboard && keyboard.length > 0) {
      body.reply_markup = { inline_keyboard: keyboard };
    }
    return callTelegramApi(token, 'sendPhoto', body, 12000);
  };
  let resp = await trySend(safeCaption, true);
  if (!resp.ok && (resp.description || '').toLowerCase().includes('parse entities')) {
    resp = await trySend(stripHtmlFallback(safeCaption), false);
  }
  if (resp.ok) {
    telegramState.totalSent += 1;
    telegramState.lastError = '';
    return { ok: true, blocked: false };
  }
  const desc = (resp.description || '').toLowerCase();
  const blocked =
    resp.status === 403 ||
    desc.includes('blocked by the user') ||
    desc.includes('user is deactivated') ||
    desc.includes('chat not found');
  return { ok: false, blocked, error: resp.description || 'Could not send photo.' };
}

async function broadcastCustomPostToSubscribers(
  token: string,
  opts: {
    htmlText: string;
    imageUrl?: string;
    photoFileId?: string;
    keyboard?: TgInlineButton[][];
  }
): Promise<{ sent: number; failed: number; totalSubscribers: number }> {
  const subs = Array.from(telegramState.subscribers.entries());
  if (subs.length === 0) {
    return { sent: 0, failed: 0, totalSubscribers: 0 };
  }
  const keyboard = opts.keyboard || [];
  let sent = 0;
  let failed = 0;
  for (const [chatId, sub] of subs) {
    let r: { ok: boolean; blocked: boolean; error?: string };
    if (opts.photoFileId) {
      r = await sendTelegramPhotoByFileId(
        token,
        chatId,
        opts.photoFileId,
        opts.htmlText,
        keyboard
      );
    } else if (opts.imageUrl) {
      r = await sendTelegramPhotoWithKeyboard(
        token,
        chatId,
        { kind: 'url', url: opts.imageUrl, filename: 'post.jpg' },
        opts.htmlText,
        keyboard
      );
    } else {
      r = await sendTelegramView(token, chatId, opts.htmlText, keyboard);
    }
    if (r.ok) {
      sub.lastSentAt = Date.now();
      sub.sendCount += 1;
      sent += 1;
    } else {
      failed += 1;
      if (r.blocked) {
        telegramState.subscribers.delete(chatId);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  if (sent > 0) {
    telegramState.lastBroadcastAt = Date.now();
  }
  return { sent, failed, totalSubscribers: subs.length };
}

async function sendTelegramStoreMessage(
  token: string,
  chatId: number,
  text: string
): Promise<{ ok: boolean; blocked: boolean; error?: string }> {
  const snap = await getLiveStoreSnapshot().catch(() => telegramState.storeCache);
  const storeName = snap?.storeName || 'Expert Store';
  const targetUrl = sanitizeTelegramTargetUrl(
    telegramState.config.targetUrl || DEFAULT_BLOGGER_STORE_URL
  );
  const buttonText =
    cleanText(telegramState.config.buttonText, 48) || 'Open Expert Store';
  const support = extractSupportContact(
    snap || ({
      supportTelegram: '@WinGoProAdmin',
      supportTelegramSupport: 't.me/WinGoProAdmin',
    } as LiveStoreSnapshot)
  );
  const customNote = (text || '').trim();
  const lines: string[] = [
    `✨ <b>${escapeHtml(storeName)} — Official Bot</b> ✨`,
    `━━━━━━━━━━━━━━━━━━`,
    `<b>Hamare Store par ye sab available hai:</b>`,
    `🎯 <b>WinGo &amp; Color Predictors</b>`,
    `💻 <b>HTML Hack &amp; Analyzer Files</b>`,
    `📱 <b>Android APK Tools &amp; Suites</b>`,
    `🎬 <b>Trick Videos &amp; PDF Guides</b>`,
    `⚡ <b>Fast &amp; Verified Delivery</b>`,
  ];
  if (customNote) {
    lines.push('', `<i>${escapeHtml(customNote.slice(0, 600))}</i>`);
  }
  lines.push(
    '',
    `💬 <b>Customer Service:</b> ${escapeHtml(support.handle)}`,
    `👇 <i>Neeche button dabain aur store open karein!</i>`
  );

  const keyboard: TgInlineButton[][] = [
    [{ text: `🛍️ ${buttonText}`, url: targetUrl }],
    [{ text: `💬 Customer Service (${support.handle})`, url: support.url }],
  ];
  if (isBotOwnerChat(chatId)) {
    keyboard.push([{ text: '🛡️ Admin Panel (Owner)', callback_data: 'adm:home' }]);
  }
  return sendTelegramView(token, chatId, lines.join('\n'), keyboard);
}

interface TgUpdatePayload {
  update_id?: number;
  message?: {
    message_id?: number;
    text?: string;
    caption?: string;
    photo?: Array<{ file_id?: string; width?: number; height?: number }>;
    chat?: { id?: number; type?: string; first_name?: string; username?: string };
  };
  callback_query?: {
    id?: string;
    data?: string;
    from?: { id?: number; first_name?: string; username?: string };
    message?: {
      message_id?: number;
      chat?: { id?: number; type?: string };
    };
  };
  my_chat_member?: {
    chat?: { id?: number; type?: string; first_name?: string; username?: string };
    new_chat_member?: { status?: string };
  };
}

async function processTelegramUpdate(
  token: string,
  upd: TgUpdatePayload
): Promise<void> {
  if (typeof upd.update_id === 'number' && upd.update_id >= telegramState.updateOffset) {
    telegramState.updateOffset = upd.update_id + 1;
  }

  if (upd.my_chat_member?.chat?.id && upd.my_chat_member.chat.type === 'private') {
    const cid = upd.my_chat_member.chat.id;
    const memberStatus = upd.my_chat_member.new_chat_member?.status;
    if (memberStatus === 'kicked' || memberStatus === 'left') {
      telegramState.subscribers.delete(cid);
      telegramState.ownerPostingChats.delete(cid);
      telegramState.ownerEditChats.delete(cid);
    } else if (memberStatus === 'member') {
      const existingSub = telegramState.subscribers.get(cid);
      if (!existingSub && telegramState.subscribers.size < TELEGRAM_MAX_SUBSCRIBERS) {
        telegramState.subscribers.set(cid, {
          chatId: cid,
          firstName: cleanText(upd.my_chat_member.chat.first_name, 60) || 'Member',
          username: cleanText(upd.my_chat_member.chat.username, 40),
          joinedAt: Date.now(),
          lastSentAt: 0,
          sendCount: 0,
        });
      }
    }
  }

  // Handle inline button callbacks (strictly owner-gated admin panel actions)
  if (upd.callback_query?.id) {
    const cq = upd.callback_query;
    const cqId = cq.id as string;
    const cid = cq.message?.chat?.id ?? cq.from?.id;
    const chatType = cq.message?.chat?.type;
    const data = String(cq.data || '');
    const msgId = cq.message?.message_id;

    if (!cid || (chatType && chatType !== 'private')) {
      await answerTgCallback(token, cqId);
      return;
    }

    if (data.startsWith('adm:')) {
      if (!isBotOwnerChat(cid)) {
        await answerTgCallback(token, cqId, 'Owner access only.', true);
        return;
      }

      if (data === 'adm:home' || data === 'adm:cancelpost') {
        telegramState.ownerPostingChats.delete(cid);
        telegramState.ownerEditChats.delete(cid);
        await answerTgCallback(token, cqId);
        const panel = buildOwnerBotAdminPanelView();
        await sendTelegramView(token, cid, panel.html, panel.keyboard, msgId);
        return;
      }

      if (data === 'adm:settings') {
        telegramState.ownerPostingChats.delete(cid);
        telegramState.ownerEditChats.delete(cid);
        await answerTgCallback(token, cqId);
        const view = buildOwnerBotSettingsView();
        await sendTelegramView(token, cid, view.html, view.keyboard, msgId);
        return;
      }

      if (data === 'adm:users') {
        telegramState.ownerPostingChats.delete(cid);
        telegramState.ownerEditChats.delete(cid);
        await answerTgCallback(token, cqId);
        const view = buildOwnerBotUsersView();
        await sendTelegramView(token, cid, view.html, view.keyboard, msgId);
        return;
      }

      if (data.startsWith('adm:int:')) {
        const mins = Number(data.slice('adm:int:'.length));
        if ([30, 60, 180, 360, 720, 1440].includes(mins)) {
          telegramState.config.intervalMinutes = mins;
          telegramState.ownerConfigDirty = true;
          syncTelegramTimers();
          await answerTgCallback(token, cqId, `Interval set to ${mins}m`);
        } else {
          await answerTgCallback(token, cqId);
        }
        const view = buildOwnerBotSettingsView();
        await sendTelegramView(token, cid, view.html, view.keyboard, msgId);
        return;
      }

      if (data.startsWith('adm:edit:')) {
        const field = data.slice('adm:edit:'.length);
        if (field === 'url' || field === 'btn' || field === 'welcome' || field === 'hourly') {
          telegramState.ownerPostingChats.delete(cid);
          telegramState.ownerEditChats.set(cid, {
            field,
            expiresAt: Date.now() + 10 * 60 * 1000,
          });
          await answerTgCallback(token, cqId);
          const labels: Record<'url' | 'btn' | 'welcome' | 'hourly', string> = {
            url: 'Naya <b>Store Link (https://...)</b> bhejein:',
            btn: 'Naya <b>Button Text</b> bhejein (max 48 letters):',
            welcome: 'Naya <b>Welcome Message</b> bhejein (/start par jayega):',
            hourly: 'Naya <b>Auto Repeat Message</b> bhejein (har interval par jayega):',
          };
          await sendTelegramView(
            token,
            cid,
            `✏️ <b>Update Setting</b>\n\n${labels[field]}\n\n<i>Cancel karne ke liye neeche button dabayein ya /cancel likhein.</i>`,
            [[{ text: '❌ Cancel', callback_data: 'adm:settings' }]],
            msgId
          );
          return;
        }
      }

      if (data === 'adm:store') {
        telegramState.ownerPostingChats.delete(cid);
        telegramState.ownerEditChats.delete(cid);
        await answerTgCallback(token, cqId);
        await sendTelegramStoreMessage(token, cid, telegramState.config.welcomeMessage);
        return;
      }

      if (data === 'adm:post') {
        telegramState.ownerEditChats.delete(cid);
        telegramState.ownerPostingChats.set(cid, Date.now() + 15 * 60 * 1000);
        await answerTgCallback(token, cqId);
        const promptLines = [
          `📝 <b>New Post Mode (Broadcast to All)</b>`,
          `━━━━━━━━━━━━━━━━━━`,
          `Ab koi bhi <b>message</b> ya <b>photo + caption</b> is chat mein bhejein.`,
          `Aapka bot wo post foran <b>tamam (${telegramState.subscribers.size}) subscribers</b> ko send kar dega.`,
          ``,
          `<i>Cancel karne ke liye neeche button dabayein ya /cancel likhein.</i>`,
        ];
        await sendTelegramView(
          token,
          cid,
          promptLines.join('\n'),
          [[{ text: '❌ Cancel', callback_data: 'adm:cancelpost' }]],
          msgId
        );
        return;
      }

      if (data === 'adm:bcast') {
        telegramState.ownerPostingChats.delete(cid);
        telegramState.ownerEditChats.delete(cid);
        await answerTgCallback(token, cqId, 'Sending store link to all subscribers...');
        const subs = Array.from(telegramState.subscribers.entries());
        let sent = 0;
        let failed = 0;
        for (const [subChatId, sub] of subs) {
          const r = await sendTelegramStoreMessage(
            token,
            subChatId,
            telegramState.config.hourlyMessage
          );
          if (r.ok) {
            sub.lastSentAt = Date.now();
            sub.sendCount += 1;
            sent += 1;
          } else {
            failed += 1;
            if (r.blocked) {
              telegramState.subscribers.delete(subChatId);
            }
          }
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        if (sent > 0) telegramState.lastBroadcastAt = Date.now();
        await sendTelegramView(
          token,
          cid,
          `📢 <b>Store Link Broadcast Complete</b>\n\n✅ Delivered: <b>${sent}</b>\n⚠️ Failed: <b>${failed}</b>`,
          [[{ text: '🛡️ Back to Admin Panel', callback_data: 'adm:home' }]]
        );
        return;
      }

      await answerTgCallback(token, cqId);
      return;
    }

    await answerTgCallback(token, cqId);
    return;
  }

  const msg = upd.message;
  if (!msg?.chat?.id || msg.chat.type !== 'private') return;

  const chatId = msg.chat.id;
  const firstName = cleanText(msg.chat.first_name, 60) || 'Member';
  const username = cleanText(msg.chat.username, 40);
  const now = Date.now();

  const existing = telegramState.subscribers.get(chatId);
  if (!existing && telegramState.subscribers.size < TELEGRAM_MAX_SUBSCRIBERS) {
    telegramState.subscribers.set(chatId, {
      chatId,
      firstName,
      username,
      joinedAt: now,
      lastSentAt: 0,
      sendCount: 0,
    });
  } else if (existing) {
    existing.firstName = firstName;
    existing.username = username;
  }

  const rawText = (msg.text || '').trim();

  // Check one-time secret Owner Admin pairing: /start adm_<code> or /admin <code>
  const pairMatch =
    rawText.match(/^\/start(?:@[A-Za-z0-9_]+)?\s+adm_([a-fA-F0-9]{12,40})$/i) ||
    rawText.match(/^\/admin(?:@[A-Za-z0-9_]+)?\s+([a-fA-F0-9]{12,40})$/i);
  if (pairMatch) {
    const candidateCode = pairMatch[1];
    if (verifyAndConsumeAdminLinkCode(candidateCode)) {
      telegramState.ownerChatId = chatId;
      telegramState.ownerChatIdDirty = true;
      telegramState.ownerPostingChats.delete(chatId);
      telegramState.ownerEditChats.delete(chatId);
      const panel = buildOwnerBotAdminPanelView();
      await sendTelegramView(
        token,
        chatId,
        `✅ <b>Owner Admin Paired Successfully!</b>\n\n${panel.html}`,
        panel.keyboard
      );
      return;
    }
    // Never reveal admin link details on invalid/expired code — reply with standard store card
    await sendTelegramStoreMessage(token, chatId, telegramState.config.welcomeMessage);
    return;
  }

  // Handle /admin command (owner only — non-owners see normal store card)
  if (/^\/admin(?:@[A-Za-z0-9_]+)?$/i.test(rawText)) {
    if (isBotOwnerChat(chatId)) {
      telegramState.ownerPostingChats.delete(chatId);
      telegramState.ownerEditChats.delete(chatId);
      const panel = buildOwnerBotAdminPanelView();
      await sendTelegramView(token, chatId, panel.html, panel.keyboard);
      return;
    }
    await sendTelegramStoreMessage(token, chatId, telegramState.config.welcomeMessage);
    return;
  }

  // Handle owner-only in-bot settings edit flow
  const editSession = telegramState.ownerEditChats.get(chatId);
  if (isBotOwnerChat(chatId) && editSession && editSession.expiresAt > now) {
    if (/^\/cancel(?:@[A-Za-z0-9_]+)?$/i.test(rawText)) {
      telegramState.ownerEditChats.delete(chatId);
      const view = buildOwnerBotSettingsView();
      await sendTelegramView(token, chatId, view.html, view.keyboard);
      return;
    }
    if (/^\/start(?:@[A-Za-z0-9_]+)?$/i.test(rawText)) {
      telegramState.ownerEditChats.delete(chatId);
    } else if (rawText) {
      let updatedMsg = '';
      if (editSession.field === 'url') {
        const cleanUrl = sanitizeTelegramTargetUrl(rawText);
        if (!cleanUrl) {
          await sendTelegramView(
            token,
            chatId,
            `⚠️ Valid <b>https://</b> ya <b>http://</b> link bhejein.`,
            [[{ text: '❌ Cancel', callback_data: 'adm:settings' }]]
          );
          return;
        }
        telegramState.config.targetUrl = cleanUrl;
        updatedMsg = '✅ Store Link updated!';
      } else if (editSession.field === 'btn') {
        const cleanBtn = cleanText(rawText, 48);
        if (!cleanBtn) {
          await sendTelegramView(
            token,
            chatId,
            `⚠️ Valid button text bhejein.`,
            [[{ text: '❌ Cancel', callback_data: 'adm:settings' }]]
          );
          return;
        }
        telegramState.config.buttonText = cleanBtn;
        updatedMsg = '✅ Button Text updated!';
      } else if (editSession.field === 'welcome') {
        telegramState.config.welcomeMessage = cleanText(rawText, 2500);
        updatedMsg = '✅ Welcome Message updated!';
      } else if (editSession.field === 'hourly') {
        telegramState.config.hourlyMessage = cleanText(rawText, 2500);
        updatedMsg = '✅ Auto Repeat Message updated!';
      }
      telegramState.ownerEditChats.delete(chatId);
      telegramState.ownerConfigDirty = true;
      syncTelegramTimers();
      const view = buildOwnerBotSettingsView();
      await sendTelegramView(token, chatId, `${updatedMsg}\n\n${view.html}`, view.keyboard);
      return;
    }
  } else if (editSession && editSession.expiresAt <= now) {
    telegramState.ownerEditChats.delete(chatId);
  }

  // Handle owner-only in-bot "New Post" broadcast flow
  const postingExpiry = telegramState.ownerPostingChats.get(chatId) || 0;
  if (isBotOwnerChat(chatId) && postingExpiry > now) {
    if (/^\/cancel(?:@[A-Za-z0-9_]+)?$/i.test(rawText)) {
      telegramState.ownerPostingChats.delete(chatId);
      const panel = buildOwnerBotAdminPanelView();
      await sendTelegramView(token, chatId, panel.html, panel.keyboard);
      return;
    }
    if (/^\/start(?:@[A-Za-z0-9_]+)?$/i.test(rawText)) {
      telegramState.ownerPostingChats.delete(chatId);
    } else {
      const photos = Array.isArray(msg.photo) ? msg.photo : [];
      const largestPhoto = photos.length > 0 ? photos[photos.length - 1] : undefined;
      const photoFileId = largestPhoto?.file_id ? String(largestPhoto.file_id) : undefined;
      const postBodyText = photoFileId
        ? String(msg.caption || '').trim().slice(0, 1000)
        : rawText.slice(0, 3800);

      if (photoFileId || postBodyText) {
        telegramState.ownerPostingChats.delete(chatId);
        const htmlText = postBodyText ? escapeHtml(postBodyText) : '';
        const res = await broadcastCustomPostToSubscribers(token, {
          htmlText,
          photoFileId,
        });
        await sendTelegramView(
          token,
          chatId,
          `✅ <b>New Post Broadcast Complete!</b>\n\n• Total Subscribers: <b>${res.totalSubscribers}</b>\n• Delivered: <b>${res.sent}</b>\n• Failed: <b>${res.failed}</b>`,
          [[{ text: '🛡️ Back to Admin Panel', callback_data: 'adm:home' }]]
        );
        return;
      }
    }
  } else if (postingExpiry > 0 && postingExpiry <= now) {
    telegramState.ownerPostingChats.delete(chatId);
  }

  const sendRes = await sendTelegramStoreMessage(
    token,
    chatId,
    telegramState.config.welcomeMessage
  );
  const sub = telegramState.subscribers.get(chatId);
  if (sendRes.ok && sub) {
    sub.lastSentAt = now;
    sub.sendCount += 1;
  } else if (sendRes.blocked) {
    telegramState.subscribers.delete(chatId);
  }
}

async function ensureTelegramWebhookRegistered(token: string): Promise<boolean> {
  const webhookBase = getPublishedWebhookBaseUrl();
  if (!webhookBase) return false;
  const secret = getTelegramWebhookSecret(token);
  const webhookUrl = `${webhookBase}/api/telegram-bot/webhook/${secret}`;
  const resp = await callTelegramApi(token, 'setWebhook', {
    url: webhookUrl,
    secret_token: secret,
    allowed_updates: ['message', 'callback_query', 'my_chat_member'],
    drop_pending_updates: false,
  });
  await callTelegramApi(token, 'setMyCommands', {
    commands: [{ command: 'start', description: 'Get Expert Store Link' }],
  }).catch(() => undefined);
  if (resp.ok) {
    telegramState.webhookClearedForToken = `wh:${token}`;
    telegramState.lastError = '';
    return true;
  }
  return false;
}

async function pollTelegramUpdates(): Promise<void> {
  if (!telegramState.config.enabled || telegramState.pollingBusy) return;
  const token = getActiveTelegramToken();
  if (!token) return;

  telegramState.pollingBusy = true;
  try {
    if (telegramState.webhookClearedForToken !== token) {
      const clearResp = await callTelegramApi(token, 'deleteWebhook', {
        drop_pending_updates: false,
      });
      await callTelegramApi(token, 'setMyCommands', {
        commands: [{ command: 'start', description: 'Get Expert Store Link' }],
      }).catch(() => undefined);
      if (clearResp.ok) {
        telegramState.webhookClearedForToken = token;
      }
    }

    const res = await callTelegramApi<TgUpdatePayload[]>(
      token,
      'getUpdates',
      {
        offset: telegramState.updateOffset,
        limit: 50,
        timeout: 20,
        allowed_updates: ['message', 'callback_query', 'my_chat_member'],
      },
      26000
    );

    telegramState.lastPollAt = Date.now();
    if (!res.ok) {
      telegramState.lastError = res.description || 'Could not poll Telegram updates.';
      // If another instance registered a webhook, force cleanup on next loop
      if ((res.description || '').toLowerCase().includes('webhook')) {
        telegramState.webhookClearedForToken = '';
      }
      return;
    }

    telegramState.lastError = '';
    const updates = Array.isArray(res.result) ? res.result : [];
    for (const upd of updates) {
      try {
        await processTelegramUpdate(token, upd);
      } catch (updErr) {
        telegramState.lastError =
          updErr instanceof Error ? updErr.message : 'Update processing error.';
      }
    }
  } catch (err) {
    telegramState.lastError =
      err instanceof Error ? err.message : 'Temporary Telegram polling error.';
  } finally {
    telegramState.pollingBusy = false;
  }
}

async function runTelegramHourlyScheduler(): Promise<void> {
  if (!telegramState.config.enabled || telegramState.schedulerBusy) return;
  const token = getActiveTelegramToken();
  if (!token || telegramState.subscribers.size === 0) return;

  const intervalMs =
    Math.max(1, Math.min(1440, telegramState.config.intervalMinutes)) * 60 * 1000;
  const now = Date.now();

  telegramState.schedulerBusy = true;
  try {
    let sentThisTick = 0;
    for (const [chatId, sub] of Array.from(telegramState.subscribers.entries())) {
      if (now - sub.lastSentAt < intervalMs) continue;
      const sendRes = await sendTelegramStoreMessage(
        token,
        chatId,
        telegramState.config.hourlyMessage
      );
      if (sendRes.ok) {
        sub.lastSentAt = Date.now();
        sub.sendCount += 1;
        sentThisTick += 1;
      } else if (sendRes.blocked) {
        telegramState.subscribers.delete(chatId);
      }
      await new Promise((r) => setTimeout(r, 60));
    }
    if (sentThisTick > 0) {
      telegramState.lastBroadcastAt = Date.now();
    }
  } finally {
    telegramState.schedulerBusy = false;
  }
}

async function runTelegramPollLoop(runId: number): Promise<void> {
  try {
    while (telegramState.pollLoopActive && telegramState.pollLoopRunId === runId) {
      if (!telegramState.config.enabled || !getActiveTelegramToken()) break;
      try {
        await pollTelegramUpdates();
      } catch {
        // Never let a transient error terminate the background loop
      }
      if (!telegramState.pollLoopActive || telegramState.pollLoopRunId !== runId) break;
      const delayMs = telegramState.lastError ? 3000 : 150;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  } finally {
    if (telegramState.pollLoopRunId === runId) {
      telegramState.pollLoopActive = false;
    }
  }
}

function syncTelegramTimers(): void {
  const token = getActiveTelegramToken();
  const shouldRun = Boolean(telegramState.config.enabled && token);

  if (shouldRun) {
    const useWebhook = Boolean(getPublishedWebhookBaseUrl());
    if (useWebhook) {
      telegramState.pollLoopActive = false;
      telegramState.pollLoopRunId += 1;
      if (telegramState.webhookClearedForToken !== `wh:${token}`) {
        void ensureTelegramWebhookRegistered(token).then((ok) => {
          if (!ok && !telegramState.pollLoopActive && telegramState.config.enabled) {
            telegramState.pollLoopActive = true;
            telegramState.pollLoopRunId += 1;
            void runTelegramPollLoop(telegramState.pollLoopRunId);
          }
        });
      }
    } else if (!telegramState.pollLoopActive) {
      telegramState.pollLoopActive = true;
      telegramState.pollLoopRunId += 1;
      void runTelegramPollLoop(telegramState.pollLoopRunId);
    }
    if (!telegramState.schedulerTimer) {
      telegramState.schedulerTimer = setInterval(() => {
        // Watchdog: keep webhook or polling alive automatically after transient errors
        const activeToken = getActiveTelegramToken();
        if (telegramState.config.enabled && activeToken) {
          if (getPublishedWebhookBaseUrl()) {
            if (telegramState.webhookClearedForToken !== `wh:${activeToken}`) {
              void ensureTelegramWebhookRegistered(activeToken);
            }
          } else if (!telegramState.pollLoopActive && !telegramState.pollingBusy) {
            telegramState.pollLoopActive = true;
            telegramState.pollLoopRunId += 1;
            void runTelegramPollLoop(telegramState.pollLoopRunId);
          }
        }
        void runTelegramHourlyScheduler();
      }, TELEGRAM_SCHEDULER_TICK_MS);
    }
  } else {
    telegramState.pollLoopActive = false;
    telegramState.pollLoopRunId += 1;
    if (telegramState.schedulerTimer) {
      clearInterval(telegramState.schedulerTimer);
      telegramState.schedulerTimer = null;
    }
  }
}

function buildTelegramStatusPayload() {
  const token = getActiveTelegramToken();
  const subscribersList = Array.from(telegramState.subscribers.values())
    .sort((a, b) => b.joinedAt - a.joinedAt)
    .slice(0, 50)
    .map((s) => ({
      chatId: String(s.chatId),
      firstName: s.firstName,
      username: s.username,
      joinedAt: new Date(s.joinedAt).toISOString(),
      lastSentAt: s.lastSentAt ? new Date(s.lastSentAt).toISOString() : null,
      sendCount: s.sendCount,
    }));

  const support = extractSupportContact(
    telegramState.storeCache || ({
      supportTelegram: '@WinGoProAdmin',
      supportTelegramSupport: 't.me/WinGoProAdmin',
    } as LiveStoreSnapshot)
  );
  return {
    hasToken: Boolean(token),
    tokenPreview: maskTelegramToken(token),
    tokenSource: telegramState.tokenSource,
    persisted: Boolean(telegramState.cloudSaved || telegramState.tokenSource === 'env'),
    cloudSaveError: telegramState.cloudSaveError,
    botUsername: telegramState.botUsername,
    botFirstName: telegramState.botFirstName,
    ownerAdminLinked: Boolean(telegramState.ownerChatId),
    ownerChatIdPreview: telegramState.ownerChatId
      ? `••••${String(telegramState.ownerChatId).slice(-4)}`
      : '',
    deliveryMode:
      token && telegramState.webhookClearedForToken === `wh:${token}`
        ? 'webhook'
        : 'polling',
    supportHandle: support.handle,
    supportUrl: support.url,
    running: Boolean(telegramState.config.enabled && token),
    subscriberCount: telegramState.subscribers.size,
    subscribers: subscribersList,
    catalogCount: telegramState.storeCache?.products.length ?? 0,
    catalogSource: telegramState.storeCache?.catalogSource ?? 'starter',
    inquiries: telegramState.inquiries.slice(0, 30),
    totalSent: telegramState.totalSent,
    lastPollAt: telegramState.lastPollAt
      ? new Date(telegramState.lastPollAt).toISOString()
      : null,
    lastBroadcastAt: telegramState.lastBroadcastAt
      ? new Date(telegramState.lastBroadcastAt).toISOString()
      : null,
    lastError: telegramState.lastError,
    config: telegramState.config,
  };
}

function getTelegramFirestorePaths(): {
  docUrl: string;
  docResourceName: string;
  commitUrl: string;
} | null {
  if (!FIREBASE_OG_CFG?.projectId || !FIREBASE_OG_CFG?.databaseId) return null;
  const project = encodeURIComponent(FIREBASE_OG_CFG.projectId);
  const database = encodeURIComponent(FIREBASE_OG_CFG.databaseId);
  const docResourceName = `projects/${FIREBASE_OG_CFG.projectId}/databases/${FIREBASE_OG_CFG.databaseId}/documents/admin_secrets/telegram_bot`;
  return {
    docUrl: `https://firestore.googleapis.com/v1/projects/${project}/databases/${database}/documents/admin_secrets/telegram_bot`,
    docResourceName,
    commitUrl: `https://firestore.googleapis.com/v1/projects/${project}/databases/${database}/documents:commit`,
  };
}

async function ensureTelegramRestoredFromCloud(ownerIdToken: string): Promise<void> {
  if (telegramState.cloudLoaded && telegramState.panelToken) return;
  if (telegramState.cloudLoaded) return;
  const paths = getTelegramFirestorePaths();
  if (!paths) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(paths.docUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${ownerIdToken}` },
      signal: controller.signal,
    });
    if (resp.status === 404) {
      telegramState.cloudLoaded = true;
      telegramState.cloudSaved = false;
      return;
    }
    if (!resp.ok) {
      // Transient or rules-pending error; leave cloudLoaded=false so next call retries
      return;
    }
    const json = (await resp.json().catch(() => ({}))) as {
      fields?: Record<string, unknown>;
    };
    const fields = json.fields;
    if (!fields) {
      telegramState.cloudLoaded = true;
      return;
    }
    const savedToken = readFsString(fields, 'token');
    if (savedToken && TELEGRAM_TOKEN_PATTERN.test(savedToken)) {
      telegramState.panelToken = savedToken;
      telegramState.cloudSaved = true;
      telegramState.cloudSaveError = '';
      telegramState.botUsername = cleanText(readFsString(fields, 'botUsername'), 60);
      telegramState.botFirstName = cleanText(readFsString(fields, 'botFirstName'), 80);
      const savedUrl = sanitizeTelegramTargetUrl(readFsString(fields, 'targetUrl'));
      const savedInterval = Math.round(readFsNumber(fields, 'intervalMinutes'));
      const savedOwner = readFsString(fields, 'ownerChatId');
      if (savedOwner && /^\d+$/.test(savedOwner)) {
        telegramState.ownerChatId = Number(savedOwner);
      }
      telegramState.config = {
        enabled: readFsBool(fields, 'enabled'),
        targetUrl: savedUrl || DEFAULT_BLOGGER_STORE_URL,
        buttonText:
          cleanText(readFsString(fields, 'buttonText'), 48) || 'Open Expert Store',
        welcomeMessage:
          cleanText(readFsString(fields, 'welcomeMessage'), 2500) ||
          telegramState.config.welcomeMessage,
        hourlyMessage:
          cleanText(readFsString(fields, 'hourlyMessage'), 2500) ||
          telegramState.config.hourlyMessage,
        intervalMinutes:
          Number.isFinite(savedInterval) && savedInterval >= 1 && savedInterval <= 1440
            ? savedInterval
            : 60,
      };
      syncTelegramTimers();
    }
    telegramState.cloudLoaded = true;
  } catch {
    // Retry on next admin call
  } finally {
    clearTimeout(timer);
  }
}

async function saveTelegramConfigToCloud(
  ownerIdToken: string
): Promise<{ ok: boolean; error?: string }> {
  if (!telegramState.panelToken || !TELEGRAM_TOKEN_PATTERN.test(telegramState.panelToken)) {
    return { ok: true };
  }
  const paths = getTelegramFirestorePaths();
  if (!paths) {
    return { ok: false, error: 'Cloud database config missing.' };
  }

  const targetUrl =
    sanitizeTelegramTargetUrl(telegramState.config.targetUrl) ||
    DEFAULT_BLOGGER_STORE_URL;
  const intervalMinutes = Math.max(
    1,
    Math.min(1440, Math.round(telegramState.config.intervalMinutes || 60))
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(paths.commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerIdToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: paths.docResourceName,
              fields: {
                token: { stringValue: telegramState.panelToken },
                botUsername: { stringValue: telegramState.botUsername.slice(0, 60) },
                botFirstName: { stringValue: telegramState.botFirstName.slice(0, 80) },
                enabled: { booleanValue: Boolean(telegramState.config.enabled) },
                targetUrl: { stringValue: targetUrl.slice(0, 400) },
                buttonText: {
                  stringValue:
                    (telegramState.config.buttonText || 'Open Expert Store').slice(0, 48),
                },
                welcomeMessage: {
                  stringValue: telegramState.config.welcomeMessage.slice(0, 2500),
                },
                hourlyMessage: {
                  stringValue: telegramState.config.hourlyMessage.slice(0, 2500),
                },
                intervalMinutes: { integerValue: String(intervalMinutes) },
                ownerChatId: {
                  stringValue: telegramState.ownerChatId
                    ? String(telegramState.ownerChatId)
                    : '',
                },
              },
            },
            updateTransforms: [
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const msg = 'Could not save bot token to permanent cloud storage.';
      telegramState.cloudSaveError = msg;
      return { ok: false, error: msg };
    }
    telegramState.cloudSaved = true;
    telegramState.cloudLoaded = true;
    telegramState.cloudSaveError = '';
    return { ok: true };
  } catch {
    const msg = 'Network error while saving bot token permanently.';
    telegramState.cloudSaveError = msg;
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

async function deleteTelegramConfigFromCloud(ownerIdToken: string): Promise<void> {
  const paths = getTelegramFirestorePaths();
  if (!paths) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(paths.docUrl, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerIdToken}` },
      signal: controller.signal,
    });
  } catch {
    // Non-fatal; RAM is already cleared
  } finally {
    clearTimeout(timer);
  }
}

async function verifyAdminBearerToken(
  req: Request
): Promise<{ ok: boolean; idToken?: string; error?: string }> {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match ? match[1].trim() : '';
  if (!idToken) {
    return { ok: false, error: 'Owner sign-in required.' };
  }
  const apiKey = FIREBASE_OG_CFG?.apiKey || '';
  if (!apiKey) {
    return { ok: false, error: 'Server auth config missing.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    if (!resp.ok) {
      return { ok: false, error: 'Invalid or expired owner session.' };
    }
    const json = (await resp.json()) as {
      users?: Array<{
        email?: string;
        emailVerified?: boolean;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const u = json.users?.[0];
    const email = (u?.email || '').trim().toLowerCase();
    const isGoogle = Boolean(
      u?.providerUserInfo?.some((p) => p.providerId === 'google.com')
    );
    const verified = Boolean(u?.emailVerified || isGoogle);
    if (email !== DEFAULT_OWNER_EMAIL.toLowerCase() || !verified) {
      return { ok: false, error: 'Only the verified store owner can manage the bot.' };
    }
    return { ok: true, idToken };
  } catch {
    return { ok: false, error: 'Could not verify owner session right now.' };
  } finally {
    clearTimeout(timer);
  }
}

const TG_ADMIN_SESSION_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');
const TG_ADMIN_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const TG_INITDATA_MAX_AGE_SEC = 24 * 60 * 60;

function verifyTelegramWebAppInitData(
  rawInitData: string,
  botToken: string
):
  | { ok: true; userId: number; firstName: string; username: string }
  | { ok: false; error: string } {
  const initData = (rawInitData || '').trim();
  if (!initData || initData.length > 8192 || !botToken) {
    return { ok: false, error: 'Missing Telegram launch verification data.' };
  }
  const params = new URLSearchParams(initData);
  const providedHash = (params.get('hash') || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedHash)) {
    return { ok: false, error: 'Invalid Telegram signature format.' };
  }
  params.delete('hash');

  const pairs: string[] = [];
  params.forEach((value, key) => {
    pairs.push(`${key}=${value}`);
  });
  pairs.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();
  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex')
    .toLowerCase();

  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  const providedBuf = Buffer.from(providedHash, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return { ok: false, error: 'Telegram signature verification failed.' };
  }

  const authDateRaw = Number(params.get('auth_date') || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !Number.isFinite(authDateRaw) ||
    authDateRaw <= 0 ||
    nowSec - authDateRaw > TG_INITDATA_MAX_AGE_SEC ||
    authDateRaw > nowSec + 300
  ) {
    return { ok: false, error: 'Telegram session expired — reopen from the bot.' };
  }

  const userJson = params.get('user') || '';
  try {
    const parsedUser = JSON.parse(userJson) as {
      id?: number;
      first_name?: string;
      username?: string;
    };
    const userId = Number(parsedUser?.id);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return { ok: false, error: 'Telegram user identity missing.' };
    }
    return {
      ok: true,
      userId,
      firstName: cleanText(parsedUser?.first_name, 60) || 'Owner',
      username: cleanText(parsedUser?.username, 40),
    };
  } catch {
    return { ok: false, error: 'Could not read Telegram user identity.' };
  }
}

function createTgAdminSessionToken(ownerChatId: number): string {
  const payload = Buffer.from(
    JSON.stringify({
      cid: ownerChatId,
      exp: Date.now() + TG_ADMIN_SESSION_TTL_MS,
      scope: 'tg-admin',
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TG_ADMIN_SESSION_KEY)
    .update(payload)
    .digest('base64url');
  return `tgadm.${payload}.${sig}`;
}

function verifyTgAdminSessionToken(
  token: string
): { ok: true; ownerChatId: number } | { ok: false } {
  if (!token.startsWith('tgadm.')) return { ok: false };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false };
  const [, payload, sig] = parts;
  if (!payload || !sig) return { ok: false };

  const expectedSig = crypto
    .createHmac('sha256', TG_ADMIN_SESSION_KEY)
    .update(payload)
    .digest('base64url');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  const sigBuf = Buffer.from(sig, 'utf8');
  if (expBuf.length !== sigBuf.length || !crypto.timingSafeEqual(expBuf, sigBuf)) {
    return { ok: false };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      cid?: number;
      exp?: number;
      scope?: string;
    };
    if (
      parsed.scope !== 'tg-admin' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now() ||
      !telegramState.ownerChatId ||
      Number(parsed.cid) !== telegramState.ownerChatId
    ) {
      return { ok: false };
    }
    return { ok: true, ownerChatId: telegramState.ownerChatId };
  } catch {
    return { ok: false };
  }
}

async function verifyOwnerAccess(
  req: Request
): Promise<
  | { ok: true; mode: 'firebase'; idToken: string }
  | { ok: true; mode: 'tg-admin'; idToken?: undefined }
  | { ok: false; error: string }
> {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearer = match ? match[1].trim() : '';
  if (bearer.startsWith('tgadm.')) {
    const check = verifyTgAdminSessionToken(bearer);
    if (check.ok) {
      return { ok: true, mode: 'tg-admin' };
    }
    return { ok: false, error: 'Telegram admin session expired — reopen from the bot.' };
  }
  const fbCheck = await verifyAdminBearerToken(req);
  if (fbCheck.ok && fbCheck.idToken) {
    return { ok: true, mode: 'firebase', idToken: fbCheck.idToken };
  }
  return { ok: false, error: fbCheck.error || 'Owner sign-in required.' };
}

function buildTelegramStoreSummary(snap: LiveStoreSnapshot | null) {
  if (!snap) return null;
  return {
    storeName: snap.storeName,
    supportHandle: extractSupportContact(snap).handle,
    supportUrl: extractSupportContact(snap).url,
    catalogSource: snap.catalogSource,
    productCount: snap.products.length,
    products: snap.products.slice(0, 30).map((p) => ({
      id: p.id,
      title: p.title,
      format: p.format,
      isFree: Boolean(p.isFree),
      pricePkr: p.pricePkr,
      priceUsdt: p.priceUsdt,
    })),
  };
}

function readFsString(
  fields: Record<string, unknown>,
  key: string
): string {
  const entry = fields[key] as { stringValue?: string } | undefined;
  return typeof entry?.stringValue === 'string' ? entry.stringValue.trim() : '';
}

function readFsNumber(
  fields: Record<string, unknown>,
  key: string
): number {
  const entry = fields[key] as
    | { integerValue?: string; doubleValue?: number }
    | undefined;
  if (typeof entry?.doubleValue === 'number' && Number.isFinite(entry.doubleValue)) {
    return entry.doubleValue;
  }
  if (typeof entry?.integerValue === 'string') {
    const n = Number(entry.integerValue);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function readFsBool(fields: Record<string, unknown>, key: string): boolean {
  const entry = fields[key] as { booleanValue?: boolean } | undefined;
  return Boolean(entry?.booleanValue);
}

async function fetchProductOgMeta(
  productId: string
): Promise<OgProductMeta | null> {
  if (!FIREBASE_OG_CFG || !PRODUCT_ID_PATTERN.test(productId)) return null;
  const now = Date.now();
  const cached = ogProductCache.get(productId);
  if (cached && cached.expiresAt > now) {
    return cached.meta;
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_OG_CFG.projectId
  )}/databases/${encodeURIComponent(
    FIREBASE_OG_CFG.databaseId
  )}/documents/products/${encodeURIComponent(productId)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const resp = await fetch(endpoint, { signal: controller.signal });
    if (!resp.ok) {
      if (ogProductCache.size > 100) ogProductCache.clear();
      ogProductCache.set(productId, {
        meta: null,
        expiresAt: now + OG_CACHE_TTL_MS,
      });
      return null;
    }
    const json = (await resp.json()) as { fields?: Record<string, unknown> };
    const fields = json.fields;
    if (!fields) return null;
    const title = readFsString(fields, 'title').slice(0, 110);
    if (!title) return null;
    const subtitle = readFsString(fields, 'subtitle');
    const description = (
      subtitle ||
      readFsString(fields, 'description') ||
      `Explore ${title} on Expert Store.`
    ).slice(0, 160);
    const rawImg = readFsString(fields, 'previewImage');
    const previewImage =
      /^https?:\/\//i.test(rawImg) ||
      (rawImg.startsWith('/') && !rawImg.startsWith('//'))
        ? rawImg
        : '';
    const meta: OgProductMeta = {
      id: productId,
      title,
      description,
      previewImage,
      isFree: readFsBool(fields, 'isFree'),
      pricePkr: readFsNumber(fields, 'pricePkr'),
    };
    if (ogProductCache.size > 100) ogProductCache.clear();
    ogProductCache.set(productId, { meta, expiresAt: now + OG_CACHE_TTL_MS });
    return meta;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractProductIdFromUrl(req: Request): string {
  const qp = req.query as Record<string, unknown>;
  const fromQuery =
    cleanText(qp.p, 120) || cleanText(qp.product, 120);
  if (fromQuery && PRODUCT_ID_PATTERN.test(fromQuery)) return fromQuery;

  const match = (req.path || '').match(/^\/product\/([^/]+)\/?$/);
  if (match && match[1]) {
    try {
      const decoded = decodeURIComponent(match[1]).trim();
      if (PRODUCT_ID_PATTERN.test(decoded)) return decoded;
    } catch {
      return '';
    }
  }
  return '';
}

function replaceTagContent(
  html: string,
  pattern: RegExp,
  replacement: string
): string {
  return pattern.test(html) ? html.replace(pattern, replacement) : html;
}

async function injectSocialMetaTags(
  rawHtml: string,
  req: Request,
  configuredAppUrl: string
): Promise<string> {
  const baseUrl =
    resolveStoreBaseUrl(req, configuredAppUrl) || DEFAULT_SHARED_APP_URL;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const defaultLogoBanner = `${cleanBase}/og-image.jpg`;
  const productId = extractProductIdFromUrl(req);

  let pageTitle = 'Expert Store – HTML Tools, APKs & Color Prediction PDFs';
  let pageDesc =
    'Explore Expert Store for verified Wingo HTML analyzers, Android APKs, strategy videos, and Color Prediction Analysis PDFs with instant access.';
  let pageUrl = `${cleanBase}/`;
  let pageImage = defaultLogoBanner;
  let pageImageAlt = 'Expert Store Official Logo';
  let ogType = 'website';
  let isCustomProductImg = false;

  if (productId) {
    const productMeta = await fetchProductOgMeta(productId);
    if (productMeta) {
      const approxInr =
        productMeta.pricePkr > 0
          ? Math.max(1, Math.round(productMeta.pricePkr / 3.25))
          : 0;
      const priceLabel = productMeta.isFree
        ? 'FREE'
        : `₹${approxInr.toLocaleString('en-IN')} INR`;
      pageTitle = `${productMeta.title} (${priceLabel}) – Expert Store`;
      pageDesc = productMeta.description;
      pageUrl = `${cleanBase}/?p=${encodeURIComponent(productMeta.id)}`;
      ogType = 'product';
      pageImageAlt = productMeta.title;
      if (productMeta.previewImage) {
        pageImage = /^https?:\/\//i.test(productMeta.previewImage)
          ? productMeta.previewImage
          : `${cleanBase}${productMeta.previewImage}`;
        isCustomProductImg = true;
      }
    } else {
      pageUrl = `${cleanBase}/?p=${encodeURIComponent(productId)}`;
    }
  }

  const eTitle = escapeHtml(pageTitle);
  const eDesc = escapeHtml(pageDesc);
  const eUrl = escapeHtml(pageUrl);
  const eImg = escapeHtml(pageImage);
  const eAlt = escapeHtml(pageImageAlt);

  let html = rawHtml;
  html = replaceTagContent(html, /<title>[\s\S]*?<\/title>/i, `<title>${eTitle}</title>`);
  html = replaceTagContent(
    html,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${eDesc}" />`
  );
  html = replaceTagContent(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${eUrl}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${ogType}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${eTitle}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${eDesc}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${eUrl}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${eImg}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+property="og:image:secure_url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:secure_url" content="${eImg}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:alt" content="${eAlt}" />`
  );
  if (isCustomProductImg) {
    html = html.replace(/<meta\s+property="og:image:width"[^>]*>\s*/i, '');
    html = html.replace(/<meta\s+property="og:image:height"[^>]*>\s*/i, '');
  }
  html = replaceTagContent(
    html,
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${eTitle}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${eDesc}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${eImg}" />`
  );
  html = replaceTagContent(
    html,
    /<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image:alt" content="${eAlt}" />`
  );
  return html;
}

interface AlertOrderItem {
  title: string;
  fileName: string;
  format: string;
  quantity: number;
  pricePkr: number;
  priceUsdt: number;
}

function getAlertConfig() {
  const adminEmail = (
    process.env.ADMIN_ALERT_EMAIL || DEFAULT_OWNER_EMAIL
  ).trim();
  const gmailUser = (process.env.GMAIL_USER || adminEmail).trim();
  const gmailAppPassword = (process.env.GMAIL_APP_PASSWORD || '')
    .replace(/\s+/g, '')
    .trim();
  const appUrl = (process.env.APP_URL || '').trim();
  const configured = Boolean(adminEmail && gmailUser && gmailAppPassword);
  return { adminEmail, gmailUser, gmailAppPassword, appUrl, configured };
}

function getApproveSigningKey(): Buffer {
  const explicit = (process.env.ORDER_APPROVE_SECRET || '').trim();
  if (explicit) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  const cfg = getAlertConfig();
  if (cfg.gmailAppPassword) {
    return crypto
      .createHash('sha256')
      .update(`${cfg.gmailAppPassword}:${cfg.adminEmail}:expert-store-approve-v1`)
      .digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

function signApproveToken(orderId: string, nowMs: number): string {
  const payload = Buffer.from(
    JSON.stringify({ orderId, exp: nowMs + APPROVE_TOKEN_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getApproveSigningKey())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyApproveToken(
  orderId: string,
  token: string
): { valid: boolean; error?: string } {
  if (!ORDER_ID_PATTERN.test(orderId)) {
    return { valid: false, error: 'Invalid order ID.' };
  }
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, error: 'Invalid approval token format.' };
  }
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getApproveSigningKey())
    .update(payloadB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return { valid: false, error: 'Malformed approval signature.' };
  }
  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return { valid: false, error: 'Approval link could not be verified.' };
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { orderId?: string; exp?: number };
    if (parsed.orderId !== orderId) {
      return { valid: false, error: 'Approval link does not match this order.' };
    }
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return { valid: false, error: 'This approval link has expired.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, error: 'Invalid approval payload.' };
  }
}

function stripHeaderBreaks(val: string, maxLen: number): string {
  return val
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function escapeHtml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(raw: string): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin + parsed.pathname.replace(/\/+$/, '');
    }
    return '';
  } catch {
    return '';
  }
}

function resolveStoreBaseUrl(req: Request, configuredAppUrl: string): string {
  const fromEnv = safeHttpUrl(configuredAppUrl);
  if (fromEnv) return fromEnv;

  const forwardedHost = cleanText(req.headers['x-forwarded-host'], 160);
  const host = (forwardedHost || cleanText(req.headers.host, 160)).split(',')[0].trim();
  const isAllowedHost =
    /^localhost(:\d+)?$/i.test(host) ||
    /^127\.0\.0\.1(:\d+)?$/.test(host) ||
    /^[a-z0-9.-]+\.run\.app$/i.test(host) ||
    /^[a-z0-9.-]+\.netlify\.app$/i.test(host);
  if (!isAllowedHost) return '';

  const forwardedProto = cleanText(req.headers['x-forwarded-proto'], 10)
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : host.startsWith('localhost') || host.startsWith('127.0.0.1')
      ? 'http'
      : 'https';
  return safeHttpUrl(`${proto}://${host}`);
}

function paymentMethodLabel(method: string): string {
  if (method === 'NayaPay') return 'NayaPay (Pakistani)';
  if (method === 'PhonePe') return 'PhonePe (Indian)';
  if (method === 'USDT') return 'USDT (All World)';
  return method;
}

function cleanupMaps(now: number): void {
  for (const [ip, hits] of ipHits.entries()) {
    const recent = hits.filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length === 0) {
      ipHits.delete(ip);
    } else {
      ipHits.set(ip, recent);
    }
  }
  for (const [orderId, ts] of sentOrderIds.entries()) {
    if (now - ts >= DEDUPE_TTL_MS) {
      sentOrderIds.delete(orderId);
    }
  }
}

function checkRateLimit(ip: string, now: number): boolean {
  cleanupMaps(now);
  const existing = ipHits.get(ip) || [];
  if (existing.length >= RATE_MAX_REQUESTS) {
    return false;
  }
  existing.push(now);
  ipHits.set(ip, existing);
  return true;
}

function sanitizeItems(raw: unknown): AlertOrderItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AlertOrderItem[] = [];
  for (const entry of raw.slice(0, 20)) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const title = cleanText(item.title, 140);
    if (!title) continue;
    const fileName = cleanText(item.fileName, 120);
    const format = cleanText(item.format, 20) || 'FILE';
    const qtyNum = Number(item.quantity);
    const quantity = Number.isFinite(qtyNum)
      ? Math.max(1, Math.min(50, Math.floor(qtyNum)))
      : 1;
    const pkrNum = Number(item.pricePkr);
    const pricePkr =
      Number.isFinite(pkrNum) && pkrNum >= 0 ? Math.round(pkrNum) : 0;
    const usdtNum = Number(item.priceUsdt);
    const priceUsdt =
      Number.isFinite(usdtNum) && usdtNum >= 0
        ? Math.round(usdtNum * 100) / 100
        : 0;
    out.push({ title, fileName, format, quantity, pricePkr, priceUsdt });
  }
  return out;
}

function createGmailTransporter(gmailUser: string, gmailAppPassword: string) {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: gmailUser,
      pass: gmailAppPassword,
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/order-alert/status', (_req: Request, res: Response) => {
    const cfg = getAlertConfig();
    res.json({ configured: cfg.configured });
  });

  // --- Public Telegram Webhook (Protected by HMAC secret path + Telegram secret header) ---
  app.post('/api/telegram-bot/webhook/:secret', async (req: Request, res: Response) => {
    const token = getActiveTelegramToken();
    if (!token || !telegramState.config.enabled) {
      res.status(200).json({ ok: true });
      return;
    }
    const expected = getTelegramWebhookSecret(token);
    const providedPath = String(req.params.secret || '');
    const providedHeader = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const pathBuf = Buffer.from(providedPath, 'utf8');
    const headerBuf = Buffer.from(providedHeader, 'utf8');
    const pathOk =
      expectedBuf.length === pathBuf.length &&
      crypto.timingSafeEqual(expectedBuf, pathBuf);
    const headerOk =
      expectedBuf.length === headerBuf.length &&
      crypto.timingSafeEqual(expectedBuf, headerBuf);
    if (!pathOk || !headerOk) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    telegramState.lastPollAt = Date.now();
    const upd = req.body as TgUpdatePayload;
    if (upd && typeof upd === 'object') {
      await processTelegramUpdate(token, upd).catch(() => undefined);
    }
    res.status(200).json({ ok: true });
  });

  // --- Telegram Mini App Owner Auto-Auth (HMAC-SHA256 initData, Zero Gmail) ---
  app.post('/api/telegram-bot/webapp-auth', async (req: Request, res: Response) => {
    const token = getActiveTelegramToken();
    if (!token) {
      res.status(400).json({ error: 'Bot token is not connected yet.' });
      return;
    }
    if (!telegramState.ownerChatId) {
      res.status(403).json({
        error: 'No owner Telegram chat is paired yet. Pair your account once from the Web Admin Panel.',
      });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const initData = typeof body.initData === 'string' ? body.initData : '';
    const verified = verifyTelegramWebAppInitData(initData, token);
    if (!verified.ok) {
      res.status(403).json({ error: verified.error });
      return;
    }
    if (verified.userId !== telegramState.ownerChatId) {
      res.status(403).json({ error: 'Access denied: only the paired store owner can open Admin Panel.' });
      return;
    }

    const sessionToken = createTgAdminSessionToken(verified.userId);
    const snap = await getLiveStoreSnapshot().catch(() => telegramState.storeCache);
    res.json({
      token: sessionToken,
      ownerName: verified.firstName,
      ownerUsername: verified.username,
      status: buildTelegramStatusPayload(),
      store: buildTelegramStoreSummary(snap),
    });
  });

  // --- Admin-Only Telegram Bot Auto-Sender Routes ---
  app.get('/api/telegram-bot/status', async (req: Request, res: Response) => {
    const authCheck = await verifyOwnerAccess(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    if (authCheck.mode === 'firebase') {
      await ensureTelegramRestoredFromCloud(authCheck.idToken);
      if ((telegramState.ownerChatIdDirty || telegramState.ownerConfigDirty) && telegramState.panelToken) {
        await saveTelegramConfigToCloud(authCheck.idToken);
        if (!telegramState.cloudSaveError) {
          telegramState.ownerChatIdDirty = false;
          telegramState.ownerConfigDirty = false;
        }
      }
    }
    const snap = await getLiveStoreSnapshot().catch(() => telegramState.storeCache);
    res.json({
      ...buildTelegramStatusPayload(),
      store: buildTelegramStoreSummary(snap),
    });
  });

  app.post('/api/telegram-bot/config', async (req: Request, res: Response) => {
    const authCheck = await verifyOwnerAccess(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
    }

    if (authCheck.mode === 'firebase') {
      await ensureTelegramRestoredFromCloud(authCheck.idToken);
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';

    if (rawToken) {
      if (authCheck.mode !== 'firebase') {
        res.status(403).json({
          error: 'Changing the bot token requires Google owner sign-in on the web admin panel.',
        });
        return;
      }
      if (!TELEGRAM_TOKEN_PATTERN.test(rawToken)) {
        res.status(400).json({ error: 'Invalid Telegram bot token format from @BotFather.' });
        return;
      }
      const me = await callTelegramApi<{ username?: string; first_name?: string }>(
        rawToken,
        'getMe'
      );
      if (!me.ok || !me.result) {
        res.status(400).json({
          error: me.description || 'Telegram rejected this bot token. Check token from @BotFather.',
        });
        return;
      }
      telegramState.panelToken = rawToken;
      telegramState.webhookClearedForToken = '';
      telegramState.botUsername = cleanText(me.result.username, 60);
      telegramState.botFirstName = cleanText(me.result.first_name, 80);
      telegramState.lastError = '';
    } else if (!getActiveTelegramToken()) {
      res.status(400).json({ error: 'Please paste your Telegram Bot Token first.' });
      return;
    } else if (!telegramState.botUsername) {
      const me = await callTelegramApi<{ username?: string; first_name?: string }>(
        getActiveTelegramToken(),
        'getMe'
      );
      if (me.ok && me.result) {
        telegramState.botUsername = cleanText(me.result.username, 60);
        telegramState.botFirstName = cleanText(me.result.first_name, 80);
      }
    }

    const nextTargetUrl = sanitizeTelegramTargetUrl(
      body.targetUrl !== undefined ? body.targetUrl : telegramState.config.targetUrl
    );
    if (!nextTargetUrl) {
      res.status(400).json({ error: 'Enter a valid http:// or https:// store link URL.' });
      return;
    }

    const rawInterval = Number(
      body.intervalMinutes !== undefined
        ? body.intervalMinutes
        : telegramState.config.intervalMinutes
    );
    const intervalMinutes = Number.isFinite(rawInterval)
      ? Math.max(1, Math.min(1440, Math.round(rawInterval)))
      : 60;

    telegramState.config = {
      enabled:
        typeof body.enabled === 'boolean'
          ? body.enabled
          : telegramState.config.enabled,
      targetUrl: nextTargetUrl,
      buttonText:
        cleanText(body.buttonText, 48) ||
        telegramState.config.buttonText ||
        'Open Expert Store',
      welcomeMessage:
        cleanText(body.welcomeMessage, 2500) ||
        telegramState.config.welcomeMessage,
      hourlyMessage:
        cleanText(body.hourlyMessage, 2500) ||
        telegramState.config.hourlyMessage,
      intervalMinutes,
    };

    if (authCheck.mode === 'firebase' && telegramState.panelToken) {
      await saveTelegramConfigToCloud(authCheck.idToken);
      if (!telegramState.cloudSaveError) {
        telegramState.ownerChatIdDirty = false;
        telegramState.ownerConfigDirty = false;
      }
    } else if (telegramState.panelToken) {
      telegramState.ownerConfigDirty = true;
    }

    syncTelegramTimers();
    res.json(buildTelegramStatusPayload());
  });

  app.post('/api/telegram-bot/broadcast', async (req: Request, res: Response) => {
    const authCheck = await verifyOwnerAccess(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    if (authCheck.mode === 'firebase') {
      await ensureTelegramRestoredFromCloud(authCheck.idToken);
    }
    const token = getActiveTelegramToken();
    if (!token) {
      res.status(400).json({ error: 'Bot token is not connected yet.' });
      return;
    }
    const subs = Array.from(telegramState.subscribers.entries());
    if (subs.length === 0) {
      res.json({ sent: 0, failed: 0, status: buildTelegramStatusPayload() });
      return;
    }

    let sent = 0;
    let failed = 0;
    for (const [chatId, sub] of subs) {
      const r = await sendTelegramStoreMessage(
        token,
        chatId,
        telegramState.config.hourlyMessage
      );
      if (r.ok) {
        sub.lastSentAt = Date.now();
        sub.sendCount += 1;
        sent += 1;
      } else {
        failed += 1;
        if (r.blocked) {
          telegramState.subscribers.delete(chatId);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    if (sent > 0) {
      telegramState.lastBroadcastAt = Date.now();
    }
    res.json({ sent, failed, status: buildTelegramStatusPayload() });
  });

  app.post('/api/telegram-bot/post', async (req: Request, res: Response) => {
    const authCheck = await verifyOwnerAccess(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    if (authCheck.mode === 'firebase') {
      await ensureTelegramRestoredFromCloud(authCheck.idToken);
    }
    const token = getActiveTelegramToken();
    if (!token) {
      res.status(400).json({ error: 'Bot token is not connected yet.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    const rawImageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const rawButtonText = typeof body.buttonText === 'string' ? body.buttonText.trim() : '';
    const rawButtonUrl = typeof body.buttonUrl === 'string' ? body.buttonUrl.trim() : '';

    let imageUrl = '';
    if (rawImageUrl) {
      imageUrl = sanitizeTelegramImageUrl(rawImageUrl);
      if (!imageUrl) {
        res.status(400).json({ error: 'Image URL must be a valid https:// link.' });
        return;
      }
    }

    if (!rawMessage && !imageUrl) {
      res.status(400).json({ error: 'Write a post message or add an image URL first.' });
      return;
    }

    const keyboard: TgInlineButton[][] = [];
    if (rawButtonText || rawButtonUrl) {
      const btnUrl = sanitizeTelegramTargetUrl(rawButtonUrl);
      const btnLabel = cleanText(rawButtonText, 48);
      if (!btnLabel || !btnUrl) {
        res.status(400).json({
          error: 'To add a button, provide both button text and a valid https:// link.',
        });
        return;
      }
      keyboard.push([{ text: btnLabel, url: btnUrl }]);
    }

    const maxLen = imageUrl ? 1000 : 3800;
    const htmlText = rawMessage ? escapeHtml(rawMessage.slice(0, maxLen)) : '';

    const result = await broadcastCustomPostToSubscribers(token, {
      htmlText,
      imageUrl: imageUrl || undefined,
      keyboard: keyboard.length > 0 ? keyboard : undefined,
    });
    res.json({
      sent: result.sent,
      failed: result.failed,
      totalSubscribers: result.totalSubscribers,
      status: buildTelegramStatusPayload(),
    });
  });

  app.post('/api/telegram-bot/sync', async (req: Request, res: Response) => {
    const authCheck = await verifyOwnerAccess(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    if (authCheck.mode === 'firebase') {
      await ensureTelegramRestoredFromCloud(authCheck.idToken);
    }
    const snap = await getLiveStoreSnapshot(true).catch(() => telegramState.storeCache);
    res.json({
      ...buildTelegramStatusPayload(),
      store: buildTelegramStoreSummary(snap),
    });
  });

  app.post('/api/telegram-bot/admin-link-code', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok || !authCheck.idToken) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    await ensureTelegramRestoredFromCloud(authCheck.idToken);
    const token = getActiveTelegramToken();
    if (!token) {
      res.status(400).json({ error: 'Connect your Telegram bot token first.' });
      return;
    }
    if (!telegramState.botUsername) {
      const me = await callTelegramApi<{ username?: string; first_name?: string }>(
        token,
        'getMe'
      );
      if (me.ok && me.result) {
        telegramState.botUsername = cleanText(me.result.username, 60);
        telegramState.botFirstName = cleanText(me.result.first_name, 80);
      }
    }
    const code = crypto.randomBytes(10).toString('hex');
    telegramState.adminLinkCode = code;
    telegramState.adminLinkExpiresAt = Date.now() + TELEGRAM_ADMIN_LINK_TTL_MS;
    const botUser = telegramState.botUsername;
    res.json({
      code,
      expiresAt: new Date(telegramState.adminLinkExpiresAt).toISOString(),
      deepLink: botUser ? `https://t.me/${botUser}?start=adm_${code}` : '',
    });
  });

  app.delete('/api/telegram-bot/admin-link', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok || !authCheck.idToken) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    telegramState.ownerChatId = null;
    telegramState.ownerChatIdDirty = false;
    telegramState.adminLinkCode = '';
    telegramState.adminLinkExpiresAt = 0;
    telegramState.ownerPostingChats.clear();
    telegramState.ownerEditChats.clear();
    if (telegramState.panelToken) {
      await saveTelegramConfigToCloud(authCheck.idToken);
    }
    res.json(buildTelegramStatusPayload());
  });

  app.delete('/api/telegram-bot/token', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok || !authCheck.idToken) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    telegramState.panelToken = '';
    telegramState.botUsername = '';
    telegramState.botFirstName = '';
    telegramState.ownerChatId = null;
    telegramState.ownerChatIdDirty = false;
    telegramState.adminLinkCode = '';
    telegramState.adminLinkExpiresAt = 0;
    telegramState.ownerPostingChats.clear();
    telegramState.ownerEditChats.clear();
    telegramState.webhookClearedForToken = '';
    telegramState.config.enabled = false;
    telegramState.lastError = '';
    telegramState.cloudSaved = false;
    telegramState.cloudLoaded = true;
    telegramState.cloudSaveError = '';
    await deleteTelegramConfigFromCloud(authCheck.idToken);
    syncTelegramTimers();
    res.json(buildTelegramStatusPayload());
  });

  // --- Referral & Deposit-Gated Product Unlock Verification API ---
  const DEFAULT_GATE_INVITE_URL =
    'https://futureworldgm.com/register?invite=FWG01864811';
  const DEFAULT_GATE_INVITE_CODE = 'FWG01864811';
  const DEFAULT_GATE_DEPOSIT_AMOUNT = 2000;
  const CLAIM_ID_RE = /^DGC-[0-9]{6}-[a-f0-9]{16}$/;
  const SAFE_CODE_RE = /^[A-Za-z0-9_-]{3,40}$/;
  const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

  interface DepositWebhookReceipt {
    claimId: string;
    userId: string;
    productId: string;
    inviteCode: string;
    platformUid: string;
    depositAmount: number;
    status: 'VERIFIED' | 'REJECTED';
    source: 'webhook' | 'api';
    note: string;
    receivedAt: string;
    signature: string;
  }

  const depositWebhookReceipts = new Map<string, DepositWebhookReceipt>();

  function isSafeExternalHttpsUrl(rawUrl: string): boolean {
    if (!rawUrl) return false;
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:') return false;
      const host = u.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host === '0.0.0.0' ||
        host === '169.254.169.254' ||
        host.endsWith('.local') ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function signDepositReceipt(payload: string): string {
    return crypto
      .createHmac('sha256', TG_ADMIN_SESSION_KEY)
      .update(payload)
      .digest('hex')
      .slice(0, 32);
  }

  function saveWebhookReceipt(receipt: DepositWebhookReceipt): void {
    depositWebhookReceipts.set(receipt.claimId, receipt);
    if (depositWebhookReceipts.size > 500) {
      const firstKey = depositWebhookReceipts.keys().next().value;
      if (firstKey) depositWebhookReceipts.delete(firstKey);
    }
  }

  async function mirrorClaimToAppsScript(
    payload: Record<string, unknown>
  ): Promise<void> {
    const url = (process.env.APPS_SCRIPT_WEBHOOK_URL || '').trim();
    if (!url || !isSafeExternalHttpsUrl(url)) return;
    try {
      const parsed = new URL(url);
      if (
        parsed.hostname !== 'script.google.com' &&
        parsed.hostname !== 'script.googleusercontent.com'
      ) {
        return;
      }
    } catch {
      return;
    }
    const secret = (process.env.DEPOSIT_GATE_WEBHOOK_SECRET || '').trim();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(secret ? { 'X-Deposit-Webhook-Secret': secret } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      // Optional mirror; non-blocking
    } finally {
      clearTimeout(timer);
    }
  }

  app.get('/api/deposit-gate/config', (_req: Request, res: Response) => {
    const externalApiUrl = (process.env.FUTUREWORLD_API_URL || '').trim();
    const externalApiKey = (process.env.FUTUREWORLD_API_KEY || '').trim();
    const webhookSecret = (process.env.DEPOSIT_GATE_WEBHOOK_SECRET || '').trim();
    const appsScriptUrl = (process.env.APPS_SCRIPT_WEBHOOK_URL || '').trim();
    res.json({
      defaultInviteUrl: DEFAULT_GATE_INVITE_URL,
      defaultInviteCode: DEFAULT_GATE_INVITE_CODE,
      defaultRequiredDepositAmount: DEFAULT_GATE_DEPOSIT_AMOUNT,
      externalApiConfigured: Boolean(
        externalApiUrl && externalApiKey && isSafeExternalHttpsUrl(externalApiUrl)
      ),
      webhookConfigured: webhookSecret.length >= 16,
      appsScriptConfigured: Boolean(appsScriptUrl && isSafeExternalHttpsUrl(appsScriptUrl)),
    });
  });

  app.post('/api/deposit-gate/verify', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const claimId = cleanText(body?.claimId, 40);
    const userId = cleanText(body?.userId, 128);
    const productId = cleanText(body?.productId, 128);
    const inviteCode = cleanText(body?.inviteCode, 40) || DEFAULT_GATE_INVITE_CODE;
    const platformUid = cleanText(body?.platformUid, 80);
    const claimedDepositAmount = Number(body?.claimedDepositAmount || 0);
    const requiredDepositAmount = Math.max(
      1,
      Number(body?.requiredDepositAmount || DEFAULT_GATE_DEPOSIT_AMOUNT)
    );
    const transactionRef = cleanText(body?.transactionRef, 120);

    if (!CLAIM_ID_RE.test(claimId) || !SAFE_ID_RE.test(userId) || !SAFE_ID_RE.test(productId)) {
      res.status(400).json({ ok: false, error: 'Invalid verification claim identifiers.' });
      return;
    }
    if (!SAFE_CODE_RE.test(inviteCode)) {
      res.status(400).json({ ok: false, error: 'Invalid invite code format.' });
      return;
    }
    if (platformUid.length < 2) {
      res.status(400).json({ ok: false, error: 'Platform User ID / UID is required.' });
      return;
    }
    if (!Number.isFinite(claimedDepositAmount) || claimedDepositAmount < requiredDepositAmount) {
      res.status(400).json({
        ok: false,
        error: `Deposit amount must be at least ${requiredDepositAmount.toLocaleString('en-US')}.`,
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(`dgate_${clientIp}`, Date.now())) {
      res.status(429).json({
        ok: false,
        error: 'Too many verification attempts. Please wait a few minutes.',
      });
      return;
    }

    // Check if a secret-authenticated webhook already verified this claim
    const cachedReceipt = depositWebhookReceipts.get(claimId);
    if (
      cachedReceipt &&
      cachedReceipt.userId === userId &&
      cachedReceipt.productId === productId &&
      cachedReceipt.inviteCode.toUpperCase() === inviteCode.toUpperCase()
    ) {
      res.json({
        ok: true,
        mode: cachedReceipt.source,
        status: cachedReceipt.status,
        verified: cachedReceipt.status === 'VERIFIED',
        receipt: cachedReceipt,
        message:
          cachedReceipt.status === 'VERIFIED'
            ? 'Webhook confirmed invite & deposit. Awaiting final product link sync.'
            : cachedReceipt.note || 'Verification rejected by webhook.',
      });
      return;
    }

    // Optional automated third-party API sync (strict SSRF-guarded HTTPS)
    const apiUrl = (process.env.FUTUREWORLD_API_URL || '').trim();
    const apiKey = (process.env.FUTUREWORLD_API_KEY || '').trim();
    if (apiUrl && apiKey && isSafeExternalHttpsUrl(apiUrl)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const apiResp = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            claimId,
            userId,
            productId,
            platformUid,
            inviteCode,
            minDepositAmount: requiredDepositAmount,
            claimedDepositAmount,
            transactionRef,
          }),
          signal: controller.signal,
        });
        if (apiResp.ok) {
          const apiJson = (await apiResp.json()) as {
            inviteMatched?: boolean;
            depositAmount?: number;
            verified?: boolean;
            reason?: string;
          };
          const depositOk =
            typeof apiJson.depositAmount === 'number' &&
            apiJson.depositAmount >= requiredDepositAmount;
          const isVerified = Boolean(
            apiJson.verified === true || (apiJson.inviteMatched === true && depositOk)
          );
          const status: 'VERIFIED' | 'REJECTED' = isVerified ? 'VERIFIED' : 'REJECTED';
          const receipt: DepositWebhookReceipt = {
            claimId,
            userId,
            productId,
            inviteCode,
            platformUid,
            depositAmount:
              typeof apiJson.depositAmount === 'number'
                ? apiJson.depositAmount
                : claimedDepositAmount,
            status,
            source: 'api',
            note: cleanText(apiJson.reason, 220),
            receivedAt: new Date().toISOString(),
            signature: signDepositReceipt(`${claimId}|${userId}|${productId}|${inviteCode}|${status}`),
          };
          saveWebhookReceipt(receipt);
          void mirrorClaimToAppsScript({ event: 'api_check', ...receipt });
          res.json({
            ok: true,
            mode: 'api',
            status,
            verified: isVerified,
            receipt,
            message: isVerified
              ? 'Automated API verified your invite & deposit. Admin will sync the unlocked link shortly.'
              : receipt.note || 'Deposit or invite code could not be verified automatically.',
          });
          return;
        }
      } catch {
        // Fall through cleanly to manual verification queue
      } finally {
        clearTimeout(timer);
      }
    }

    // Honest manual fallback when automated third-party API sync is not connected
    void mirrorClaimToAppsScript({
      event: 'claim_submitted',
      claimId,
      userId,
      productId,
      inviteCode,
      platformUid,
      claimedDepositAmount,
      requiredDepositAmount,
      transactionRef,
      status: 'PENDING_VERIFICATION',
      submittedAt: new Date().toISOString(),
    });

    res.json({
      ok: true,
      mode: 'manual',
      status: 'PENDING_VERIFICATION',
      verified: false,
      disclaimer:
        'Automated third-party API sync for FutureWorldGM is not connected on this server. Your request stays securely locked as PENDING_VERIFICATION until the store admin or verified webhook approves your invite & deposit.',
      message: 'Claim submitted and queued for verification.',
    });
  });

  app.post('/api/deposit-gate/webhook', (req: Request, res: Response) => {
    const expectedSecret = (process.env.DEPOSIT_GATE_WEBHOOK_SECRET || '').trim();
    if (expectedSecret.length < 16) {
      res.status(503).json({
        ok: false,
        error: 'Webhook secret not configured. Set DEPOSIT_GATE_WEBHOOK_SECRET in Settings -> Secrets.',
      });
      return;
    }
    const providedSecret = String(req.headers['x-deposit-webhook-secret'] || '').trim();
    const expectedBuf = Buffer.from(expectedSecret, 'utf8');
    const providedBuf = Buffer.from(providedSecret, 'utf8');
    if (
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      res.status(403).json({ ok: false, error: 'Invalid webhook secret.' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const claimId = cleanText(body?.claimId, 40);
    const userId = cleanText(body?.userId, 128);
    const productId = cleanText(body?.productId, 128);
    const inviteCode = cleanText(body?.inviteCode, 40);
    const platformUid = cleanText(body?.platformUid, 80);
    const depositAmount = Number(body?.depositAmount || 0);
    const requiredDepositAmount = Math.max(
      1,
      Number(body?.requiredDepositAmount || DEFAULT_GATE_DEPOSIT_AMOUNT)
    );
    const rawStatus = cleanText(body?.status, 30).toUpperCase();
    const note = cleanText(body?.reason || body?.note, 240);

    if (!CLAIM_ID_RE.test(claimId) || !SAFE_ID_RE.test(userId) || !SAFE_ID_RE.test(productId)) {
      res.status(400).json({ ok: false, error: 'Invalid claimId, userId, or productId.' });
      return;
    }
    if (!SAFE_CODE_RE.test(inviteCode)) {
      res.status(400).json({ ok: false, error: 'Invalid inviteCode.' });
      return;
    }
    if (rawStatus !== 'VERIFIED' && rawStatus !== 'REJECTED') {
      res.status(400).json({ ok: false, error: 'status must be VERIFIED or REJECTED.' });
      return;
    }
    if (rawStatus === 'VERIFIED' && (!Number.isFinite(depositAmount) || depositAmount < requiredDepositAmount)) {
      res.status(400).json({
        ok: false,
        error: `Cannot verify deposit below required threshold (${requiredDepositAmount}).`,
      });
      return;
    }

    const receipt: DepositWebhookReceipt = {
      claimId,
      userId,
      productId,
      inviteCode,
      platformUid,
      depositAmount: Number.isFinite(depositAmount) ? depositAmount : 0,
      status: rawStatus,
      source: 'webhook',
      note,
      receivedAt: new Date().toISOString(),
      signature: signDepositReceipt(`${claimId}|${userId}|${productId}|${inviteCode}|${rawStatus}`),
    };
    saveWebhookReceipt(receipt);
    void mirrorClaimToAppsScript({ event: 'webhook_verified', ...receipt });

    res.json({ ok: true, receipt });
  });

  app.get('/api/deposit-gate/webhook-receipts', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(401).json({ ok: false, error: authCheck.error });
      return;
    }
    res.json({
      ok: true,
      receipts: Array.from(depositWebhookReceipts.values()),
    });
  });

  app.post('/api/deposit-gate/admin/decision', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(401).json({ ok: false, error: authCheck.error });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    const claimId = cleanText(body?.claimId, 40);
    const userId = cleanText(body?.userId, 128);
    const productId = cleanText(body?.productId, 128);
    const inviteCode = cleanText(body?.inviteCode, 40);
    const decision = cleanText(body?.decision, 20).toUpperCase();
    const depositAmount = Number(body?.depositAmount || 0);
    const requiredDepositAmount = Math.max(
      1,
      Number(body?.requiredDepositAmount || DEFAULT_GATE_DEPOSIT_AMOUNT)
    );
    const reason = cleanText(body?.reason, 300);

    if (!CLAIM_ID_RE.test(claimId) || !SAFE_ID_RE.test(userId) || !SAFE_ID_RE.test(productId)) {
      res.status(400).json({ ok: false, error: 'Invalid claim payload.' });
      return;
    }
    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      res.status(400).json({ ok: false, error: 'decision must be APPROVE or REJECT.' });
      return;
    }
    if (decision === 'APPROVE') {
      if (!Number.isFinite(depositAmount) || depositAmount < requiredDepositAmount) {
        res.status(400).json({
          ok: false,
          error: `Verified deposit must be >= ${requiredDepositAmount}.`,
        });
        return;
      }
      if (!SAFE_CODE_RE.test(inviteCode)) {
        res.status(400).json({ ok: false, error: 'Valid invite code confirmation required.' });
        return;
      }
    } else if (!reason) {
      res.status(400).json({ ok: false, error: 'Rejection reason is required.' });
      return;
    }

    const decidedAt = new Date().toISOString();
    const status: 'VERIFIED' | 'REJECTED' = decision === 'APPROVE' ? 'VERIFIED' : 'REJECTED';
    const receipt = {
      claimId,
      userId,
      productId,
      inviteCode,
      depositAmount,
      status,
      reason,
      decidedAt,
      signature: signDepositReceipt(`${claimId}|${userId}|${productId}|${inviteCode}|${status}|${decidedAt}`),
    };
    void mirrorClaimToAppsScript({ event: 'admin_decision', ...receipt });
    res.json({ ok: true, receipt });
  });

  app.get('/api/deposit-gate/apps-script-template', (_req: Request, res: Response) => {
    const code = `// Google Apps Script Web App (Deploy as Web App -> Execute as: Me -> Access: Anyone)
// 1. Create a Google Sheet with tab name: DepositClaims
// 2. Row 1 headers:
//    timestamp | claimId | userId | productId | inviteCode | platformUid | depositAmount | transactionRef | status | reason | verifiedBy
// 3. Project Settings -> Script Properties:
//    WEBHOOK_SECRET = <your strong random secret>
//    INVITE_CODE    = ${DEFAULT_GATE_INVITE_CODE}
//    MIN_DEPOSIT    = ${DEFAULT_GATE_DEPOSIT_AMOUNT}

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('WEBHOOK_SECRET') || '';
  var body = JSON.parse(e.postData.contents || '{}');
  if (!secret || body.secret !== secret) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DepositClaims');
  if (!sheet) throw new Error('Sheet DepositClaims not found');

  var action = body.action || 'submit';
  if (action === 'submit') {
    var minDep = Number(props.getProperty('MIN_DEPOSIT') || ${DEFAULT_GATE_DEPOSIT_AMOUNT});
    if (Number(body.depositAmount || 0) < minDep) {
      return jsonOut({ ok: false, error: 'Deposit below minimum ' + minDep });
    }
    sheet.appendRow([
      new Date().toISOString(),
      body.claimId || '',
      body.userId || '',
      body.productId || '',
      body.inviteCode || props.getProperty('INVITE_CODE'),
      body.platformUid || '',
      Number(body.depositAmount || 0),
      body.transactionRef || '',
      'PENDING_VERIFICATION',
      '',
      ''
    ]);
    return jsonOut({ ok: true, status: 'PENDING_VERIFICATION' });
  }

  if (action === 'status') {
    var rows = sheet.getDataRange().getValues();
    for (var i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][1]) === String(body.claimId)) {
        return jsonOut({
          ok: true,
          claimId: rows[i][1],
          status: rows[i][8],
          reason: rows[i][9]
        });
      }
    }
    return jsonOut({ ok: false, status: 'NOT_FOUND' });
  }
  return jsonOut({ ok: false, error: 'Unknown action' });
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`;
    res.json({
      ok: true,
      sheetName: 'DepositClaims',
      headers: [
        'timestamp',
        'claimId',
        'userId',
        'productId',
        'inviteCode',
        'platformUid',
        'depositAmount',
        'transactionRef',
        'status',
        'reason',
        'verifiedBy',
      ],
      code,
    });
  });

  app.post('/api/order-alert/verify-approve', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const orderId = cleanText(body?.orderId, 40);
    const token = cleanText(body?.token, 500);
    const result = verifyApproveToken(orderId, token);
    if (!result.valid) {
      res.status(401).json({ valid: false, error: result.error });
      return;
    }
    res.json({ valid: true, orderId });
  });

  app.post('/api/order-alert', async (req: Request, res: Response) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp, now)) {
      res.status(429).json({
        sent: false,
        configured: getAlertConfig().configured,
        error: 'Too many alert requests. Please wait a few minutes.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ sent: false, error: 'Invalid request body.' });
      return;
    }

    const orderId = cleanText(body.orderId, 40);
    if (!ORDER_ID_PATTERN.test(orderId)) {
      res.status(400).json({ sent: false, error: 'Invalid order ID.' });
      return;
    }

    if (sentOrderIds.has(orderId)) {
      res.json({
        sent: true,
        duplicate: true,
        configured: getAlertConfig().configured,
      });
      return;
    }

    const buyerName = cleanText(body.buyerName, 100);
    const buyerContact = cleanText(body.buyerContact, 120);
    const buyerEmail = cleanText(body.buyerEmail, 160);
    const paymentMethod = cleanText(body.paymentMethod, 30);
    const amountPaid = cleanText(body.amountPaid, 60);
    const transactionId = cleanText(body.transactionId, 120);
    const buyerType = body.buyerType === 'Member' ? 'Member' : 'Guest';
    const rawUsername = cleanText(body.username, 30).toLowerCase();
    const username = USERNAME_PATTERN.test(rawUsername) ? rawUsername : '';
    const totalPkrNum = Number(body.totalPkr);
    const totalPkr =
      Number.isFinite(totalPkrNum) && totalPkrNum >= 0
        ? Math.round(totalPkrNum)
        : 0;
    const totalUsdtNum = Number(body.totalUsdt);
    const totalUsdt =
      Number.isFinite(totalUsdtNum) && totalUsdtNum >= 0
        ? Math.round(totalUsdtNum * 100) / 100
        : 0;
    const rawInrRate = Number(body.pkrPerInrRate);
    const pkrPerInrRate =
      Number.isFinite(rawInrRate) && rawInrRate > 0 ? rawInrRate : 3.25;
    const toInr = (val: number) =>
      val <= 0 ? 0 : Math.max(1, Math.round(val / pkrPerInrRate));
    const totalInr = toInr(totalPkr);
    const items = sanitizeItems(body.items);

    if (
      !buyerName ||
      !buyerContact ||
      !ALLOWED_PAYMENT_METHODS.has(paymentMethod) ||
      !amountPaid ||
      !transactionId ||
      items.length === 0
    ) {
      res.status(400).json({
        sent: false,
        error: 'Missing required order details.',
      });
      return;
    }

    const cfg = getAlertConfig();
    if (!cfg.configured) {
      res.status(200).json({
        sent: false,
        configured: false,
        message: 'Gmail alert secret not configured yet.',
      });
      return;
    }

    const methodText = paymentMethodLabel(paymentMethod);
    const accountLabel =
      buyerType === 'Member' && username
        ? `@${username} (Member)`
        : buyerType === 'Member'
        ? 'Member Account'
        : 'Guest Buyer';
    const pktTime = new Intl.DateTimeFormat('en-PK', {
      timeZone: 'Asia/Karachi',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(now));

    const safeStoreUrl = resolveStoreBaseUrl(req, cfg.appUrl);
    const approveToken = signApproveToken(orderId, now);
    const approveUrl = safeStoreUrl
      ? `${safeStoreUrl}/?approveOrder=${encodeURIComponent(orderId)}&approveToken=${encodeURIComponent(approveToken)}`
      : '';
    const adminPanelUrl = safeStoreUrl ? `${safeStoreUrl}/#admin` : '';

    const subject = stripHeaderBreaks(
      `[New Order] ${orderId} | ${username ? `@${username}` : buyerName} | ${methodText} | ${amountPaid}`,
      180
    );

    const textLines = [
      `New Order Received — Expert Store`,
      `==================================`,
      `Order ID: ${orderId}`,
      `Time (PKT): ${pktTime}`,
      `Buyer Name: ${buyerName}`,
      `Username: ${accountLabel}`,
      ...(buyerEmail ? [`Buyer Gmail / Email: ${buyerEmail}`] : []),
      `Telegram / Contact: ${buyerContact}`,
      `Payment Method: ${methodText}`,
      `Amount Paid: ${amountPaid}`,
      `Transaction ID (TID / UTR): ${transactionId}`,
      `Order Total: ${paymentMethod === 'NayaPay' ? `Rs ${totalPkr.toLocaleString('en-PK')} PKR / ` : ''}₹${totalInr.toLocaleString('en-IN')} INR / $${totalUsdt.toFixed(2)} USDT`,
      ``,
      `Items Ordered:`,
      ...items.map(
        (it, i) =>
          `${i + 1}. ${it.title} (${it.format}) x${it.quantity} — ${paymentMethod === 'NayaPay' ? `Rs ${it.pricePkr.toLocaleString('en-PK')} PKR / ` : ''}₹${toInr(it.pricePkr).toLocaleString('en-IN')} INR / $${it.priceUsdt.toFixed(2)}`
      ),
      ...(approveUrl
        ? [``, `Approve Order Directly: ${approveUrl}`]
        : []),
      ...(adminPanelUrl ? [`Open Admin Panel: ${adminPanelUrl}`] : []),
    ];

    const htmlItems = items
      .map(
        (it) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">
              <strong>${escapeHtml(it.title)}</strong>
              <div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(it.format)}${it.fileName ? ` · ${escapeHtml(it.fileName)}` : ''}</div>
            </td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;text-align:center;">x${it.quantity}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;text-align:right;white-space:nowrap;">${paymentMethod === 'NayaPay' ? `Rs ${it.pricePkr.toLocaleString('en-PK')} PKR<br><span style="font-size:11px;color:#64748b;">₹${toInr(it.pricePkr).toLocaleString('en-IN')} · $${it.priceUsdt.toFixed(2)}</span>` : `₹${toInr(it.pricePkr).toLocaleString('en-IN')} INR<br><span style="font-size:11px;color:#64748b;">$${it.priceUsdt.toFixed(2)}</span>`}</td>
          </tr>`
      )
      .join('');

    const htmlBody = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:20px;border-radius:12px;">
        <div style="background:#5b21b6;color:#ffffff;padding:18px 22px;border-radius:10px 10px 0 0;">
          <h1 style="margin:0;font-size:18px;">New Pending Order — Expert Store</h1>
          <p style="margin:4px 0 0;font-size:13px;color:#ede9fe;">Order ${escapeHtml(orderId)} · ${escapeHtml(pktTime)} (PKT)</p>
        </div>
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 10px 10px;padding:20px 22px;">
          <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:12px 14px;margin-bottom:16px;">
            <div style="font-size:11px;font-weight:bold;color:#047857;text-transform:uppercase;letter-spacing:0.04em;">Transaction ID / UTR / TID</div>
            <div style="font-family:Consolas,monospace;font-size:18px;font-weight:bold;color:#064e3b;margin-top:4px;word-break:break-all;">${escapeHtml(transactionId)}</div>
          </div>

          <table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:13px;">
            <tr>
              <td style="padding:6px 0;color:#64748b;width:42%;">Buyer Name</td>
              <td style="padding:6px 0;color:#0f172a;font-weight:bold;">${escapeHtml(buyerName)}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;color:#64748b;">Username / Account</td>
              <td style="padding:6px 0;color:#5b21b6;font-weight:bold;">${escapeHtml(accountLabel)}</td>
            </tr>
            ${
              buyerEmail
                ? `<tr>
                    <td style="padding:6px 0;color:#64748b;">Buyer Gmail / Email</td>
                    <td style="padding:6px 0;color:#0f172a;font-weight:bold;">${escapeHtml(buyerEmail)}</td>
                  </tr>`
                : ''
            }
            <tr>
              <td style="padding:6px 0;color:#64748b;">Telegram / Contact</td>
              <td style="padding:6px 0;color:#0f172a;font-weight:bold;">${escapeHtml(buyerContact)}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;color:#64748b;">Payment Method</td>
              <td style="padding:6px 0;color:#5b21b6;font-weight:bold;">${escapeHtml(methodText)}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;color:#64748b;">Amount Paid</td>
              <td style="padding:6px 0;color:#047857;font-weight:bold;font-size:15px;">${escapeHtml(amountPaid)}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;color:#64748b;">Order Total</td>
              <td style="padding:6px 0;color:#0f172a;">${paymentMethod === 'NayaPay' ? `Rs ${totalPkr.toLocaleString('en-PK')} PKR · ` : ''}₹${totalInr.toLocaleString('en-IN')} INR · $${totalUsdt.toFixed(2)} USDT</td>
            </tr>
          </table>

          <h2 style="margin:16px 0 8px;font-size:14px;color:#0f172a;">Ordered Items</h2>
          <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="padding:8px 10px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase;">Item</th>
                <th style="padding:8px 10px;text-align:center;font-size:11px;color:#475569;text-transform:uppercase;">Qty</th>
                <th style="padding:8px 10px;text-align:right;font-size:11px;color:#475569;text-transform:uppercase;">Price</th>
              </tr>
            </thead>
            <tbody>${htmlItems}</tbody>
          </table>

          ${
            approveUrl
              ? `<div style="margin-top:20px;text-align:center;">
                  <a href="${escapeHtml(approveUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-size:14px;font-weight:bold;padding:12px 26px;border-radius:8px;margin-right:8px;margin-bottom:8px;">✓ Approve Order Now</a>
                  <a href="${escapeHtml(adminPanelUrl)}" style="display:inline-block;background:#5b21b6;color:#ffffff;text-decoration:none;font-size:13px;font-weight:bold;padding:12px 20px;border-radius:8px;margin-bottom:8px;">Open Admin Panel</a>
                </div>`
              : ''
          }
          <p style="margin:16px 0 0;font-size:11px;color:#94a3b8;text-align:center;">First verify the TID inside your ${escapeHtml(methodText)} app. Clicking Approve opens a secure confirmation signed by ${escapeHtml(cfg.adminEmail)}.</p>
        </div>
      </div>`;

    try {
      const transporter = createGmailTransporter(
        cfg.gmailUser,
        cfg.gmailAppPassword
      );
      await transporter.sendMail({
        from: `"Expert Store Alerts" <${stripHeaderBreaks(cfg.gmailUser, 120)}>`,
        to: cfg.adminEmail,
        subject,
        text: textLines.join('\n'),
        html: htmlBody,
      });

      sentOrderIds.set(orderId, now);
      res.json({ sent: true, configured: true });
    } catch (err) {
      console.error(
        'Order alert email failed:',
        err instanceof Error ? err.message : 'Unknown SMTP error'
      );
      res.status(502).json({
        sent: false,
        configured: true,
        error: 'Could not send Gmail alert right now.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    // Inject dynamic OpenGraph / Twitter preview cards on HTML page requests before Vite serves index.html
    app.get('/{*splat}', async (req: Request, res: Response, next) => {
      const accept = String(req.headers.accept || '');
      const isAssetOrApi =
        req.path.startsWith('/api/') ||
        req.path.startsWith('/@') ||
        req.path.startsWith('/src/') ||
        req.path.startsWith('/node_modules/') ||
        req.path.startsWith('/assets/') ||
        /\.[a-z0-9]{2,6}$/i.test(req.path);
      if (isAssetOrApi || (accept && !accept.includes('text/html') && !accept.includes('*/*'))) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(indexPath, 'utf8');
        const injected = await injectSocialMetaTags(
          template,
          req,
          getAlertConfig().appUrl
        );
        const transformed = await vite.transformIndexHtml(req.originalUrl, injected);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          index: false,
          maxAge: '1d',
        })
      );
      app.get('/{*splat}', async (req: Request, res: Response) => {
        const indexFile = path.join(distPath, 'index.html');
        try {
          const template = fs.readFileSync(indexFile, 'utf8');
          const injected = await injectSocialMetaTags(
            template,
            req,
            getAlertConfig().appUrl
          );
          res.status(200).set({ 'Content-Type': 'text/html' }).end(injected);
        } catch {
          res.sendFile(indexFile);
        }
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Expert Store server listening on http://0.0.0.0:${PORT}`);
    void getLiveStoreSnapshot().catch(() => undefined);
    const envOwnerRaw = (process.env.TELEGRAM_OWNER_CHAT_ID || '').trim();
    if (/^\d{5,20}$/.test(envOwnerRaw) && !telegramState.ownerChatId) {
      telegramState.ownerChatId = Number(envOwnerRaw);
    }
    const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (envToken && TELEGRAM_TOKEN_PATTERN.test(envToken)) {
      telegramState.config.enabled = true;
      void callTelegramApi<{ username?: string; first_name?: string }>(envToken, 'getMe')
        .then((me) => {
          if (me.ok && me.result) {
            telegramState.botUsername = cleanText(me.result.username, 60);
            telegramState.botFirstName = cleanText(me.result.first_name, 80);
          }
        })
        .catch(() => undefined);
      syncTelegramTimers();
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
