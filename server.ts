import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import nodemailer from 'nodemailer';
import path from 'path';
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
const DEFAULT_BLOGGER_STORE_URL =
  'https://wingopredictorpropkr.blogspot.com/2026/12/expert-store.html';
const TELEGRAM_TOKEN_PATTERN = /^\d{6,14}:[A-Za-z0-9_-]{25,64}$/;
const TELEGRAM_SCHEDULER_TICK_MS = 60 * 1000;
const TELEGRAM_MAX_SUBSCRIBERS = 5000;

interface TelegramSubscriber {
  chatId: number;
  firstName: string;
  username: string;
  joinedAt: number;
  lastSentAt: number;
  sendCount: number;
}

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
  config: TelegramBotConfigState;
  subscribers: Map<number, TelegramSubscriber>;
  updateOffset: number;
  pollingBusy: boolean;
  schedulerBusy: boolean;
  webhookClearedForToken: string;
  totalSent: number;
  lastPollAt: number | null;
  lastBroadcastAt: number | null;
  lastError: string;
  pollLoopActive: boolean;
  pollLoopRunId: number;
  schedulerTimer: ReturnType<typeof setInterval> | null;
} = {
  panelToken: '',
  tokenSource: 'none',
  botUsername: '',
  botFirstName: '',
  config: {
    enabled: false,
    targetUrl: DEFAULT_BLOGGER_STORE_URL,
    buttonText: 'Open Expert Store',
    welcomeMessage:
      'Welcome to Expert Store! Tap the button below to access our latest tools, APKs, PDFs, and VIP predictors.',
    hourlyMessage:
      'Expert Store Live Link! Tap below anytime to check our latest predictors, HTML files, and offers.',
    intervalMinutes: 60,
  },
  subscribers: new Map<number, TelegramSubscriber>(),
  updateOffset: 0,
  pollingBusy: false,
  schedulerBusy: false,
  webhookClearedForToken: '',
  totalSent: 0,
  lastPollAt: null,
  lastBroadcastAt: null,
  lastError: '',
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

async function sendTelegramStoreMessage(
  token: string,
  chatId: number,
  text: string
): Promise<{ ok: boolean; blocked: boolean; error?: string }> {
  const targetUrl = sanitizeTelegramTargetUrl(
    telegramState.config.targetUrl || DEFAULT_BLOGGER_STORE_URL
  );
  const buttonText =
    cleanText(telegramState.config.buttonText, 48) || 'Open Expert Store';
  const baseText = (text || telegramState.config.welcomeMessage).trim();

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text: baseText.slice(0, 3800),
    disable_web_page_preview: true,
  };
  if (targetUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: `🛍️ ${buttonText}`, url: targetUrl }]],
    };
  }
  const resp = await callTelegramApi(token, 'sendMessage', payload, 8000);
  if (resp.ok) {
    telegramState.totalSent += 1;
    telegramState.lastError = '';
    return { ok: true, blocked: false };
  }
  const errText = resp.description || 'Telegram sendMessage failed.';
  const desc = errText.toLowerCase();
  const blocked =
    resp.status === 403 ||
    desc.includes('blocked by the user') ||
    desc.includes('chat not found') ||
    desc.includes('deactivated');
  if (!blocked) {
    telegramState.lastError = `Send error: ${errText}`;
  }
  return { ok: false, blocked, error: errText };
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
        commands: [
          { command: 'start', description: 'Open Expert Store & Get Link' },
          { command: 'store', description: 'Get Direct Store Link' },
          { command: 'link', description: 'Get Latest Store Link' },
        ],
      }).catch(() => undefined);
      if (clearResp.ok) {
        telegramState.webhookClearedForToken = token;
      }
    }

    const res = await callTelegramApi<
      Array<{
        update_id: number;
        message?: {
          text?: string;
          chat?: { id?: number; type?: string; first_name?: string; username?: string };
        };
        callback_query?: {
          id?: string;
          data?: string;
          from?: { id?: number; first_name?: string; username?: string };
          message?: {
            chat?: { id?: number; type?: string };
          };
        };
        my_chat_member?: {
          chat?: { id?: number; type?: string; first_name?: string; username?: string };
          new_chat_member?: { status?: string };
        };
      }>
    >(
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
      return;
    }

    const updates = Array.isArray(res.result) ? res.result : [];
    for (const upd of updates) {
      if (typeof upd.update_id === 'number' && upd.update_id >= telegramState.updateOffset) {
        telegramState.updateOffset = upd.update_id + 1;
      }

      // Handle user tapping inline "Get Latest Link" button
      if (upd.callback_query?.id) {
        await callTelegramApi(token, 'answerCallbackQuery', {
          callback_query_id: upd.callback_query.id,
          text: 'Sending latest Expert Store link...',
        }).catch(() => undefined);
        const cbChat = upd.callback_query.message?.chat;
        if (cbChat?.id && cbChat.type === 'private') {
          const cbNow = Date.now();
          const cbFirst = cleanText(upd.callback_query.from?.first_name, 60) || 'Member';
          const cbUser = cleanText(upd.callback_query.from?.username, 40);
          if (!telegramState.subscribers.has(cbChat.id) && telegramState.subscribers.size < TELEGRAM_MAX_SUBSCRIBERS) {
            telegramState.subscribers.set(cbChat.id, {
              chatId: cbChat.id,
              firstName: cbFirst,
              username: cbUser,
              joinedAt: cbNow,
              lastSentAt: 0,
              sendCount: 0,
            });
          }
          const cbRes = await sendTelegramStoreMessage(
            token,
            cbChat.id,
            telegramState.config.welcomeMessage
          );
          const sub = telegramState.subscribers.get(cbChat.id);
          if (cbRes.ok && sub) {
            sub.lastSentAt = cbNow;
            sub.sendCount += 1;
          } else if (cbRes.blocked) {
            telegramState.subscribers.delete(cbChat.id);
          }
        }
        continue;
      }

      if (upd.my_chat_member?.chat?.id && upd.my_chat_member.chat.type === 'private') {
        const cid = upd.my_chat_member.chat.id;
        const memberStatus = upd.my_chat_member.new_chat_member?.status;
        if (memberStatus === 'kicked' || memberStatus === 'left') {
          telegramState.subscribers.delete(cid);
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

      const msg = upd.message;
      if (!msg?.chat?.id || msg.chat.type !== 'private') continue;

      const chatId = msg.chat.id;
      const firstName = cleanText(msg.chat.first_name, 60) || 'Member';
      const username = cleanText(msg.chat.username, 40);
      const rawText = (typeof msg.text === 'string' ? msg.text : '').trim().toLowerCase();
      const now = Date.now();

      const existing = telegramState.subscribers.get(chatId);
      const isTriggerCommand =
        !existing ||
        rawText === '/start' ||
        rawText.startsWith('/start ') ||
        rawText === '/store' ||
        rawText === '/link' ||
        rawText === '/menu' ||
        rawText === 'start' ||
        rawText === 'store' ||
        rawText === 'link' ||
        rawText === 'open' ||
        rawText === 'hi' ||
        rawText === 'hello';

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

      if (isTriggerCommand) {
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
    }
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
  while (telegramState.pollLoopActive && telegramState.pollLoopRunId === runId) {
    if (!telegramState.config.enabled || !getActiveTelegramToken()) break;
    await pollTelegramUpdates();
    if (!telegramState.pollLoopActive || telegramState.pollLoopRunId !== runId) break;
    await new Promise((r) => setTimeout(r, 120));
  }
}

function syncTelegramTimers(): void {
  const token = getActiveTelegramToken();
  const shouldRun = Boolean(telegramState.config.enabled && token);

  if (shouldRun) {
    if (!telegramState.pollLoopActive) {
      telegramState.pollLoopActive = true;
      telegramState.pollLoopRunId += 1;
      void runTelegramPollLoop(telegramState.pollLoopRunId);
    }
    if (!telegramState.schedulerTimer) {
      telegramState.schedulerTimer = setInterval(() => {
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

  return {
    hasToken: Boolean(token),
    tokenPreview: maskTelegramToken(token),
    tokenSource: telegramState.tokenSource,
    botUsername: telegramState.botUsername,
    botFirstName: telegramState.botFirstName,
    running: Boolean(telegramState.config.enabled && token),
    subscriberCount: telegramState.subscribers.size,
    subscribers: subscribersList,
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

async function verifyAdminBearerToken(req: Request): Promise<{ ok: boolean; error?: string }> {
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
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not verify owner session right now.' };
  } finally {
    clearTimeout(timer);
  }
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

  // --- Admin-Only Telegram Bot Auto-Sender Routes ---
  app.get('/api/telegram-bot/status', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    res.json(buildTelegramStatusPayload());
  });

  app.post('/api/telegram-bot/config', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';

    if (rawToken) {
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

    syncTelegramTimers();
    res.json(buildTelegramStatusPayload());
  });

  app.post('/api/telegram-bot/broadcast', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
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

  app.delete('/api/telegram-bot/token', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(401).json({ error: authCheck.error });
      return;
    }
    telegramState.panelToken = '';
    telegramState.botUsername = '';
    telegramState.botFirstName = '';
    telegramState.webhookClearedForToken = '';
    telegramState.config.enabled = false;
    telegramState.lastError = '';
    syncTelegramTimers();
    res.json(buildTelegramStatusPayload());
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
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
