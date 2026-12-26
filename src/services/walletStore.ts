import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  Order,
  OrderItem,
  Product,
  ReferralCodeEntry,
  ReferralRecord,
  ReferralSettings,
  UserProfile,
  WalletSummary,
  WalletTransaction,
  WalletTxDirection,
  WalletTxMethod,
  WalletTxStatus,
  WalletTxType,
} from '../types/store';
import { isVaultUserId } from './firestoreStore';

const REFERRAL_STORAGE_KEY = 'awe_referral_code_v1';

export const DEFAULT_PUBLIC_SITE_URL =
  'https://wingopredictorpropkr.blogspot.com/2026/12/expert-store.html';

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  enabled: true,
  commissionPercent: 10,
  minDepositInr: 100,
  minWithdrawInr: 200,
  rewardEnabled: true,
  rewardRequiredInvites: 5,
  rewardRequiredBuyers: 2,
  publicSiteUrl: DEFAULT_PUBLIC_SITE_URL,
  note: 'Share your personal referral link. Invite 5 friends and when 2 of them buy any predictor through your link, you automatically unlock that predictor FREE in My Orders — plus earn commission on every verified purchase!',
};

function sanitizePublicSiteUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const host = parsed.hostname.toLowerCase();
    // Never emit AI Studio editor/wrapper hostnames in public share links
    if (
      host === 'aistudio.google.com' ||
      host.endsWith('.aistudio.google.com') ||
      host === 'ai.studio' ||
      host.endsWith('.ai.studio') ||
      host === 'gemini.google.com'
    ) {
      return '';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`.slice(0, 240);
  } catch {
    return '';
  }
}

function isLegacyNetlifyUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase().endsWith('.netlify.app');
  } catch {
    return false;
  }
}

export function resolvePublicSiteBaseUrl(configuredUrl?: string): string {
  const fromConfig = sanitizePublicSiteUrl(configuredUrl);
  if (fromConfig && !isLegacyNetlifyUrl(fromConfig)) return fromConfig;

  return DEFAULT_PUBLIC_SITE_URL;
}

function appendQueryParams(baseUrl: string, params: URLSearchParams): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  const qs = params.toString();
  if (!qs) return clean;

  if (clean.includes('?')) {
    return `${clean}&${qs}`;
  }

  try {
    const parsed = new URL(clean);
    const hasFileExt = /\.(html?|php|aspx?|jsp)$/i.test(parsed.pathname);
    if (hasFileExt || (parsed.pathname && parsed.pathname !== '/')) {
      return `${clean}?${qs}`;
    }
  } catch {
    if (/\.(html?|php|aspx?|jsp)$/i.test(clean)) {
      return `${clean}?${qs}`;
    }
  }

  return `${clean}/?${qs}`;
}

export function buildReferralShareUrl(input: {
  configuredSiteUrl?: string;
  referralCode?: string | null;
}): string {
  const base = resolvePublicSiteBaseUrl(input.configuredSiteUrl);
  const params = new URLSearchParams();
  const ref = normalizeReferralCode(input.referralCode || '');
  if (ref.length >= 3) {
    params.set('ref', ref);
  }
  return appendQueryParams(base, params);
}

export function buildProductShareUrl(input: {
  productId: string;
  configuredSiteUrl?: string;
  referralCode?: string | null;
}): string {
  const base = resolvePublicSiteBaseUrl(input.configuredSiteUrl);
  const params = new URLSearchParams();
  params.set('p', input.productId.trim());
  const ref = normalizeReferralCode(input.referralCode || '');
  if (ref.length >= 3) {
    params.set('ref', ref);
  }
  return appendQueryParams(base, params);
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
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateWalletTxId(): string {
  const sixDigit = Math.floor(100000 + Math.random() * 900000);
  return `WTX-${sixDigit}-${randomHex(4)}`;
}

function clampStr(val: string | undefined | null, max: number): string {
  return (val || '').trim().slice(0, max);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function normalizeReferralCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 42);
}

export function saveReferralCodeLocal(code: string): void {
  const clean = normalizeReferralCode(code);
  if (clean.length < 3) return;
  try {
    localStorage.setItem(REFERRAL_STORAGE_KEY, clean);
  } catch {
    // ignore storage errors
  }
}

export function loadReferralCodeLocal(): string {
  try {
    return normalizeReferralCode(localStorage.getItem(REFERRAL_STORAGE_KEY) || '');
  } catch {
    return '';
  }
}

export function clearReferralCodeLocal(): void {
  try {
    localStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function subscribeReferralSettings(
  onSettings: (settings: ReferralSettings) => void
): () => void {
  return onSnapshot(
    doc(db, 'store', 'referral_settings'),
    (snap) => {
      if (!snap.exists()) {
        onSettings(DEFAULT_REFERRAL_SETTINGS);
        return;
      }
      const d = snap.data();
      onSettings({
        enabled: typeof d.enabled === 'boolean' ? d.enabled : true,
        commissionPercent:
          typeof d.commissionPercent === 'number'
            ? Math.min(50, Math.max(0, d.commissionPercent))
            : DEFAULT_REFERRAL_SETTINGS.commissionPercent,
        minDepositInr:
          typeof d.minDepositInr === 'number' && d.minDepositInr >= 1
            ? Math.round(d.minDepositInr)
            : DEFAULT_REFERRAL_SETTINGS.minDepositInr,
        minWithdrawInr:
          typeof d.minWithdrawInr === 'number' && d.minWithdrawInr >= 1
            ? Math.round(d.minWithdrawInr)
            : DEFAULT_REFERRAL_SETTINGS.minWithdrawInr,
        rewardEnabled:
          typeof d.rewardEnabled === 'boolean'
            ? d.rewardEnabled
            : DEFAULT_REFERRAL_SETTINGS.rewardEnabled,
        rewardRequiredInvites:
          typeof d.rewardRequiredInvites === 'number' && d.rewardRequiredInvites >= 1
            ? Math.min(100, Math.round(d.rewardRequiredInvites))
            : DEFAULT_REFERRAL_SETTINGS.rewardRequiredInvites,
        rewardRequiredBuyers:
          typeof d.rewardRequiredBuyers === 'number' && d.rewardRequiredBuyers >= 1
            ? Math.min(50, Math.round(d.rewardRequiredBuyers))
            : DEFAULT_REFERRAL_SETTINGS.rewardRequiredBuyers,
        publicSiteUrl:
          typeof d.publicSiteUrl === 'string'
            ? clampStr(d.publicSiteUrl, 240)
            : '',
        note: d.note ? String(d.note) : DEFAULT_REFERRAL_SETTINGS.note,
        updatedAt: timestampToIso(d.updatedAt),
      });
    },
    () => {
      onSettings(DEFAULT_REFERRAL_SETTINGS);
    }
  );
}

export async function saveReferralSettingsToFirestore(
  settings: ReferralSettings
): Promise<void> {
  const path = 'store/referral_settings';
  try {
    const cleanSiteUrl = sanitizePublicSiteUrl(settings.publicSiteUrl);
    const payload: Record<string, unknown> = {
      enabled: Boolean(settings.enabled),
      commissionPercent: Math.min(
        50,
        Math.max(0, Math.round((Number(settings.commissionPercent) || 0) * 10) / 10)
      ),
      minDepositInr: Math.min(
        100000,
        Math.max(1, Math.round(Number(settings.minDepositInr) || 100))
      ),
      minWithdrawInr: Math.min(
        100000,
        Math.max(1, Math.round(Number(settings.minWithdrawInr) || 200))
      ),
      rewardEnabled: settings.rewardEnabled !== false,
      rewardRequiredInvites: Math.min(
        100,
        Math.max(1, Math.round(Number(settings.rewardRequiredInvites) || 5))
      ),
      rewardRequiredBuyers: Math.min(
        50,
        Math.max(1, Math.round(Number(settings.rewardRequiredBuyers) || 2))
      ),
      publicSiteUrl: cleanSiteUrl,
      note: clampStr(settings.note, 300),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'store', 'referral_settings'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function deriveUserReferralCode(user: UserProfile): string {
  if (user.username) {
    const clean = normalizeReferralCode(user.username);
    if (clean.length >= 3) return clean;
  }
  const base = normalizeReferralCode(user.name.replace(/\s+/g, ''));
  const suffix = user.id.replace(/[^a-z0-9]/gi, '').slice(-5).toLowerCase();
  const merged = `${base.slice(0, 12) || 'user'}_${suffix}`;
  return normalizeReferralCode(merged);
}

export async function ensureReferralCodeForUser(
  user: UserProfile
): Promise<string> {
  const shortCode = deriveUserReferralCode(user);
  const uidCode = normalizeReferralCode(user.id);
  const primaryCode =
    uidCode.length >= 3 && uidCode.length <= 42 && uidCode === user.id.toLowerCase()
      ? uidCode
      : shortCode;

  const ensureEntry = async (codeToWrite: string): Promise<boolean> => {
    const clean = normalizeReferralCode(codeToWrite);
    if (clean.length < 3 || clean.length > 42) return false;
    const ref = doc(db, 'referral_codes', clean);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return String(snap.data().referrerUserId || '') === user.id;
    }
    await setDoc(ref, {
      code: clean,
      referrerUserId: user.id,
      referrerName: clampStr(user.name || user.username || 'Member', 60),
      createdAt: serverTimestamp(),
    });
    return true;
  };

  try {
    // Always ensure the legacy/short username code stays mapped too (if free)
    if (shortCode !== primaryCode) {
      await ensureEntry(shortCode).catch(() => false);
    }
    const ok = await ensureEntry(primaryCode);
    if (ok) return primaryCode;

    // Fallback handle on rare collision
    const altCode = normalizeReferralCode(
      `${shortCode.slice(0, 20)}_${user.id.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase()}`
    );
    await ensureEntry(altCode).catch(() => false);
    return altCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `referral_codes/${primaryCode}`);
  }
}

export async function lookupReferralCode(
  rawCode: string
): Promise<ReferralCodeEntry | null> {
  const trimmed = rawCode.trim().replace(/^@+/, '');
  const code = normalizeReferralCode(trimmed);
  if (code.length < 3) return null;

  if (code.length <= 42) {
    try {
      const snap = await getDoc(doc(db, 'referral_codes', code));
      if (snap.exists()) {
        const d = snap.data();
        return {
          code: String(d.code || code),
          referrerUserId: String(d.referrerUserId || ''),
          referrerName: String(d.referrerName || 'Member'),
          createdAt: timestampToIso(d.createdAt),
        };
      }
    } catch {
      // fall through to direct UID lookup
    }
  }

  // Fallback: direct vault UID lookup (lets anyone share or enter a raw Member UID)
  if (/^v_[a-f0-9]{36}$/.test(code)) {
    try {
      const userSnap = await getDoc(doc(db, 'users', code));
      if (userSnap.exists()) {
        const d = userSnap.data();
        return {
          code,
          referrerUserId: userSnap.id,
          referrerName: String(d.name || d.username || 'Member'),
          createdAt: timestampToIso(d.createdAt),
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

function emptyWalletSummary(userId: string): WalletSummary {
  return {
    userId,
    balanceInr: 0,
    totalDepositedInr: 0,
    totalWithdrawnInr: 0,
    totalReferralEarnedInr: 0,
    referralCount: 0,
  };
}

function mapWalletSummary(userId: string, d: Record<string, unknown>): WalletSummary {
  return {
    userId: String(d.userId || userId),
    balanceInr: Math.max(0, Number(d.balanceInr) || 0),
    totalDepositedInr: Math.max(0, Number(d.totalDepositedInr) || 0),
    totalWithdrawnInr: Math.max(0, Number(d.totalWithdrawnInr) || 0),
    totalReferralEarnedInr: Math.max(0, Number(d.totalReferralEarnedInr) || 0),
    referralCount: Math.max(0, Math.round(Number(d.referralCount) || 0)),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export async function ensureWalletSummaryInitialized(userId: string): Promise<void> {
  if (!userId) return;
  const ref = doc(db, 'users', userId, 'wallet', 'summary');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId,
        balanceInr: 0,
        totalDepositedInr: 0,
        totalWithdrawnInr: 0,
        totalReferralEarnedInr: 0,
        referralCount: 0,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal; summary will still render as zero until created
  }
}

export function subscribeWalletSummary(
  userId: string,
  onSummary: (summary: WalletSummary) => void
): () => void {
  const ref = doc(db, 'users', userId, 'wallet', 'summary');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onSummary(emptyWalletSummary(userId));
        return;
      }
      onSummary(mapWalletSummary(userId, snap.data()));
    },
    () => {
      onSummary(emptyWalletSummary(userId));
    }
  );
}

function mapWalletTx(docId: string, d: Record<string, unknown>): WalletTransaction {
  return {
    id: String(d.id || docId),
    userId: String(d.userId || ''),
    username: d.username ? String(d.username) : undefined,
    userName: String(d.userName || 'Member'),
    userContact: d.userContact ? String(d.userContact) : undefined,
    type: d.type as WalletTxType,
    status: d.status as WalletTxStatus,
    direction: d.direction as WalletTxDirection,
    amountInr: Math.max(0, Number(d.amountInr) || 0),
    amountUsdt:
      typeof d.amountUsdt === 'number' && Number.isFinite(d.amountUsdt)
        ? d.amountUsdt
        : undefined,
    method: d.method as WalletTxMethod,
    reference: d.reference ? String(d.reference) : undefined,
    paymentScreenshotUrl:
      typeof d.paymentScreenshotUrl === 'string' &&
      d.paymentScreenshotUrl.startsWith('data:image/')
        ? d.paymentScreenshotUrl
        : undefined,
    accountName: d.accountName ? String(d.accountName) : undefined,
    note: d.note ? String(d.note) : undefined,
    sourceOrderId: d.sourceOrderId ? String(d.sourceOrderId) : undefined,
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function subscribeUserWalletTransactions(
  userId: string,
  onTransactions: (txs: WalletTransaction[]) => void
): () => void {
  if (isVaultUserId(userId)) {
    const txUnsubs = new Map<string, () => void>();
    const txMap = new Map<string, WalletTransaction>();
    const emit = () => {
      const list = Array.from(txMap.values());
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      onTransactions(list);
    };
    const refsQ = query(
      collection(db, 'users', userId, 'wallet_refs'),
      limit(60)
    );
    const unsubRefs = onSnapshot(
      refsQ,
      (snap) => {
        const activeIds = new Set(
          snap.docs.map((d) => String(d.data().txId || d.id))
        );
        for (const [id, unsub] of txUnsubs.entries()) {
          if (!activeIds.has(id)) {
            unsub();
            txUnsubs.delete(id);
            txMap.delete(id);
          }
        }
        if (activeIds.size === 0) {
          emit();
          return;
        }
        for (const txId of activeIds) {
          if (txUnsubs.has(txId)) continue;
          const u = onSnapshot(
            doc(db, 'wallet_transactions', txId),
            (txSnap) => {
              if (!txSnap.exists()) {
                txMap.delete(txId);
              } else {
                txMap.set(txId, mapWalletTx(txSnap.id, txSnap.data()));
              }
              emit();
            },
            () => undefined
          );
          txUnsubs.set(txId, u);
        }
      },
      () => emit()
    );
    return () => {
      unsubRefs();
      for (const u of txUnsubs.values()) u();
      txUnsubs.clear();
    };
  }

  const q = query(
    collection(db, 'wallet_transactions'),
    where('userId', '==', userId),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapWalletTx(d.id, d.data()));
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      onTransactions(list);
    },
    () => onTransactions([])
  );
}

export function subscribeAdminWalletTransactions(
  onTransactions: (txs: WalletTransaction[]) => void,
  onSyncError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'wallet_transactions'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapWalletTx(d.id, d.data()));
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      onTransactions(list);
    },
    (error) => {
      if (onSyncError) {
        try {
          handleFirestoreError(error, OperationType.LIST, 'wallet_transactions');
        } catch (e) {
          onSyncError(e as Error);
        }
      }
    }
  );
}

export async function submitDepositRequest(input: {
  user: UserProfile;
  amountInr: number;
  amountUsdt?: number;
  method: 'NayaPay' | 'PhonePe' | 'USDT';
  reference: string;
  paymentScreenshotUrl?: string;
}): Promise<string> {
  const txId = generateWalletTxId();
  const cleanAmount = Math.round(Number(input.amountInr) || 0);
  const cleanRef = clampStr(input.reference, 160);
  if (cleanAmount <= 0 || !cleanRef) {
    throw new Error('Enter a valid deposit amount and transaction ID / UTR.');
  }

  const batch = writeBatch(db);
  const docData: Record<string, unknown> = {
    id: txId,
    userId: input.user.id,
    userName: clampStr(input.user.name || input.user.username || 'Member', 100),
    type: 'deposit',
    status: 'Pending',
    direction: 'credit',
    amountInr: cleanAmount,
    method: input.method,
    reference: cleanRef,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.user.username) docData.username = clampStr(input.user.username, 40);
  if (input.user.contact) docData.userContact = clampStr(input.user.contact, 120);
  if (typeof input.amountUsdt === 'number' && input.amountUsdt > 0) {
    docData.amountUsdt = Math.round(input.amountUsdt * 100) / 100;
  }
  const rawProof = (input.paymentScreenshotUrl || '').trim();
  if (
    rawProof &&
    rawProof.length <= 140000 &&
    /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(rawProof)
  ) {
    docData.paymentScreenshotUrl = rawProof;
  }

  batch.set(doc(db, 'wallet_transactions', txId), docData);
  batch.set(doc(db, 'users', input.user.id, 'wallet_refs', txId), {
    txId,
    userId: input.user.id,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wallet_transactions/${txId}`);
  }
}

export async function submitWithdrawRequest(input: {
  user: UserProfile;
  amountInr: number;
  method: 'NayaPay' | 'UPI' | 'PhonePe' | 'USDT';
  accountName: string;
  reference: string;
}): Promise<string> {
  const txId = generateWalletTxId();
  const cleanAmount = Math.round(Number(input.amountInr) || 0);
  const cleanRef = clampStr(input.reference, 160);
  const cleanAccName = clampStr(input.accountName, 100);
  if (cleanAmount <= 0 || !cleanRef || !cleanAccName) {
    throw new Error('Fill in amount, account name, and UPI ID / USDT address.');
  }

  const batch = writeBatch(db);
  const docData: Record<string, unknown> = {
    id: txId,
    userId: input.user.id,
    userName: clampStr(input.user.name || input.user.username || 'Member', 100),
    type: 'withdraw',
    status: 'Pending',
    direction: 'debit',
    amountInr: cleanAmount,
    method: input.method,
    accountName: cleanAccName,
    reference: cleanRef,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.user.username) docData.username = clampStr(input.user.username, 40);
  if (input.user.contact) docData.userContact = clampStr(input.user.contact, 120);

  batch.set(doc(db, 'wallet_transactions', txId), docData);
  batch.set(doc(db, 'users', input.user.id, 'wallet_refs', txId), {
    txId,
    userId: input.user.id,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wallet_transactions/${txId}`);
  }
}

export async function adminProcessWalletTransaction(input: {
  tx: WalletTransaction;
  nextStatus: 'Approved' | 'Rejected';
  adminNote?: string;
}): Promise<void> {
  const { tx, nextStatus } = input;
  if (tx.status !== 'Pending') {
    throw new Error('This request has already been processed.');
  }

  const summaryRef = doc(db, 'users', tx.userId, 'wallet', 'summary');
  const txRef = doc(db, 'wallet_transactions', tx.id);
  const note = clampStr(input.adminNote, 300);

  try {
    const batch = writeBatch(db);

    if (nextStatus === 'Approved') {
      const snap = await getDoc(summaryRef);
      const cur = snap.exists()
        ? mapWalletSummary(tx.userId, snap.data())
        : emptyWalletSummary(tx.userId);

      if (tx.type === 'deposit') {
        batch.set(summaryRef, {
          userId: tx.userId,
          balanceInr: Math.round((cur.balanceInr + tx.amountInr) * 100) / 100,
          totalDepositedInr:
            Math.round((cur.totalDepositedInr + tx.amountInr) * 100) / 100,
          totalWithdrawnInr: cur.totalWithdrawnInr,
          totalReferralEarnedInr: cur.totalReferralEarnedInr,
          referralCount: cur.referralCount,
          updatedAt: serverTimestamp(),
        });
      } else if (tx.type === 'withdraw') {
        if (cur.balanceInr < tx.amountInr) {
          throw new Error(
            `Insufficient wallet balance (Available: ₹${cur.balanceInr.toLocaleString('en-IN')}, Requested: ₹${tx.amountInr.toLocaleString('en-IN')}).`
          );
        }
        batch.set(summaryRef, {
          userId: tx.userId,
          balanceInr: Math.round((cur.balanceInr - tx.amountInr) * 100) / 100,
          totalDepositedInr: cur.totalDepositedInr,
          totalWithdrawnInr:
            Math.round((cur.totalWithdrawnInr + tx.amountInr) * 100) / 100,
          totalReferralEarnedInr: cur.totalReferralEarnedInr,
          referralCount: cur.referralCount,
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.update(txRef, {
      status: nextStatus,
      ...(note ? { note } : {}),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient wallet')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `wallet_transactions/${tx.id}`
    );
  }
}

export async function adminAdjustUserWallet(input: {
  member: UserProfile;
  direction: 'credit' | 'debit';
  amountInr: number;
  note?: string;
}): Promise<void> {
  const cleanAmount = Math.round(Number(input.amountInr) || 0);
  if (cleanAmount <= 0) {
    throw new Error('Enter a valid amount in INR.');
  }

  const txId = generateWalletTxId();
  const summaryRef = doc(db, 'users', input.member.id, 'wallet', 'summary');
  const note = clampStr(
    input.note ||
      (input.direction === 'credit'
        ? 'Manual bonus / credit by admin'
        : 'Manual adjustment / deduction by admin'),
    300
  );

  try {
    const snap = await getDoc(summaryRef);
    const cur = snap.exists()
      ? mapWalletSummary(input.member.id, snap.data())
      : emptyWalletSummary(input.member.id);

    if (input.direction === 'debit' && cur.balanceInr < cleanAmount) {
      throw new Error(
        `Cannot deduct ₹${cleanAmount.toLocaleString('en-IN')} — current balance is ₹${cur.balanceInr.toLocaleString('en-IN')}.`
      );
    }

    const nextBalance =
      input.direction === 'credit'
        ? cur.balanceInr + cleanAmount
        : cur.balanceInr - cleanAmount;

    const batch = writeBatch(db);
    batch.set(summaryRef, {
      userId: input.member.id,
      balanceInr: Math.round(nextBalance * 100) / 100,
      totalDepositedInr: cur.totalDepositedInr,
      totalWithdrawnInr: cur.totalWithdrawnInr,
      totalReferralEarnedInr: cur.totalReferralEarnedInr,
      referralCount: cur.referralCount,
      updatedAt: serverTimestamp(),
    });

    const txData: Record<string, unknown> = {
      id: txId,
      userId: input.member.id,
      userName: clampStr(input.member.name || input.member.username || 'Member', 100),
      type: 'admin_adjustment',
      status: 'Approved',
      direction: input.direction,
      amountInr: cleanAmount,
      method: 'Admin',
      reference: 'ADMIN-ADJ',
      note,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.member.username) txData.username = clampStr(input.member.username, 40);
    if (input.member.contact) txData.userContact = clampStr(input.member.contact, 120);

    batch.set(doc(db, 'wallet_transactions', txId), txData);
    batch.set(doc(db, 'users', input.member.id, 'wallet_refs', txId), {
      txId,
      userId: input.member.id,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Cannot deduct')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `users/${input.member.id}/wallet/summary`
    );
  }
}

export function subscribeUserReferrals(
  userId: string,
  onReferrals: (records: ReferralRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'users', userId, 'referrals'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ReferralRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          referredUserId: String(d.referredUserId || docSnap.id),
          referredUsername: d.referredUsername
            ? String(d.referredUsername)
            : undefined,
          referredName: String(d.referredName || d.referredUsername || 'Member'),
          referralCode: String(d.referralCode || ''),
          referrerUserId: String(d.referrerUserId || userId),
          ordersCount: Math.max(0, Math.round(Number(d.ordersCount) || 0)),
          totalOrderInr: Math.max(0, Number(d.totalOrderInr) || 0),
          totalCommissionInr: Math.max(0, Number(d.totalCommissionInr) || 0),
          lastProductId: d.lastProductId ? String(d.lastProductId) : undefined,
          lastProductTitle: d.lastProductTitle
            ? String(d.lastProductTitle)
            : undefined,
          joinedAt: timestampToIso(d.joinedAt),
          updatedAt: timestampToIso(d.updatedAt),
        };
      });
      list.sort((a, b) => {
        if (b.totalOrderInr !== a.totalOrderInr) {
          return b.totalOrderInr - a.totalOrderInr;
        }
        return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
      });
      onReferrals(list);
    },
    () => onReferrals([])
  );
}

async function generateDeterministicRewardOrderId(
  referrerUid: string,
  milestone: number
): Promise<string> {
  const seed = `reward:${referrerUid}:${milestone}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(seed);
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    const bytes = new Uint8Array(hashBuf);
    const num =
      ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    const sixDigits = String((num % 900000) + 100000);
    const hex8 = Array.from(bytes.slice(4, 8))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `ORD-${sixDigits}-${hex8}`;
  }
  // Simple fallback hash for environments without Web Crypto
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const sixDigits = String(((h >>> 0) % 900000) + 100000);
  const hex8 = (h >>> 0).toString(16).padStart(8, '0');
  return `ORD-${sixDigits}-${hex8}`;
}

async function maybeGrantReferralFreePredictor(input: {
  referrerUid: string;
  referrerData: Record<string, unknown>;
  currentOrder: Order;
  primaryItem?: OrderItem;
  rewardEnabled: boolean;
  requiredInvites: number;
  requiredBuyers: number;
  deliverablesMap?: Record<string, string>;
  productsCatalog?: Product[];
}): Promise<string | undefined> {
  const {
    referrerUid,
    referrerData,
    currentOrder,
    primaryItem,
    rewardEnabled,
    requiredInvites,
    requiredBuyers,
    deliverablesMap,
    productsCatalog,
  } = input;

  if (!rewardEnabled || requiredInvites < 1 || requiredBuyers < 1) {
    return undefined;
  }

  const refsSnap = await getDocs(
    query(collection(db, 'users', referrerUid, 'referrals'), limit(100))
  );
  const invitedCount = refsSnap.size;
  if (invitedCount < requiredInvites) return undefined;

  const paidBuyers = refsSnap.docs
    .map((d) => d.data())
    .filter((d) => Math.max(0, Number(d.ordersCount) || 0) > 0);

  if (paidBuyers.length < requiredBuyers) return undefined;

  const milestone = Math.floor(paidBuyers.length / requiredBuyers);
  if (milestone < 1) return undefined;

  const rewardOrderId = await generateDeterministicRewardOrderId(
    referrerUid,
    milestone
  );
  const existingRewardSnap = await getDoc(doc(db, 'orders', rewardOrderId));
  if (existingRewardSnap.exists()) {
    return undefined;
  }

  // Pick the predictor bought most frequently by the referred buyers (tie-break: current order item)
  const tallies = new Map<string, { count: number; title: string }>();
  for (const buyer of paidBuyers) {
    const pid = typeof buyer.lastProductId === 'string' ? buyer.lastProductId.trim() : '';
    const pTitle =
      typeof buyer.lastProductTitle === 'string' ? buyer.lastProductTitle.trim() : '';
    if (!pid) continue;
    const prev = tallies.get(pid);
    tallies.set(pid, {
      count: (prev?.count || 0) + 1,
      title: pTitle || prev?.title || '',
    });
  }

  let winningProductId = primaryItem?.productId || '';
  let winningProductTitle = primaryItem?.title || '';
  let bestCount = -1;

  tallies.forEach((entry, pid) => {
    const isCurrentBoost = pid === primaryItem?.productId ? 0.5 : 0;
    const score = entry.count + isCurrentBoost;
    if (score > bestCount) {
      bestCount = score;
      winningProductId = pid;
      winningProductTitle = entry.title || winningProductTitle;
    }
  });

  if (!winningProductId) return undefined;

  const catalogMatch = productsCatalog?.find((p) => p.id === winningProductId);
  const orderItemMatch = currentOrder.items.find(
    (it) => it.productId === winningProductId
  );

  let downloadUrl =
    (deliverablesMap && deliverablesMap[winningProductId]) || '';

  if (!downloadUrl) {
    try {
      const delivSnap = await getDoc(
        doc(db, 'product_deliverables', winningProductId)
      );
      if (delivSnap.exists()) {
        const dUrl = delivSnap.data()?.downloadUrl;
        if (typeof dUrl === 'string' && dUrl.trim()) {
          downloadUrl = dUrl.trim();
        }
      }
    } catch {
      // Ignore lookup fallback errors and check catalog/order item
    }
  }

  if (!downloadUrl) {
    downloadUrl =
      orderItemMatch?.downloadUrl || catalogMatch?.downloadUrl || '';
  }

  const rewardTitle = clampStr(
    winningProductTitle ||
      catalogMatch?.title ||
      orderItemMatch?.title ||
      'Predictor Reward',
    140
  );

  const rewardItem: OrderItem = {
    productId: winningProductId,
    title: rewardTitle,
    fileName:
      orderItemMatch?.fileName || catalogMatch?.fileName || `${rewardTitle}.html`,
    format: orderItemMatch?.format || catalogMatch?.format || 'HTML',
    fileSize: orderItemMatch?.fileSize || catalogMatch?.fileSize || 'Digital',
    pricePkr: 0,
    priceUsdt: 0,
    quantity: 1,
    downloadUrl: downloadUrl.slice(0, 1000),
  };

  const buyerName = clampStr(
    String(referrerData.name || referrerData.username || 'Member'),
    100
  );
  const buyerContact = clampStr(
    String(
      referrerData.contact ||
        referrerData.email ||
        referrerData.username ||
        'Referral Reward'
    ),
    120
  );

  const orderPayload: Record<string, unknown> = {
    id: rewardOrderId,
    userId: referrerUid,
    buyerName,
    buyerContact,
    paymentMethod: 'Wallet',
    amountPaid: 'FREE (Referral Reward)',
    transactionId: `REF-REWARD-${milestone}`,
    totalPkr: 0,
    totalUsdt: 0,
    items: [rewardItem],
    status: 'Verified / Approved',
    referralCommissionInr: 0,
    referralCredited: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (referrerData.email) {
    orderPayload.buyerEmail = clampStr(String(referrerData.email), 160);
  }
  if (referrerData.username) {
    orderPayload.buyerUsername = clampStr(String(referrerData.username), 40);
  }

  const rewardBatch = writeBatch(db);
  rewardBatch.set(doc(db, 'orders', rewardOrderId), orderPayload);
  rewardBatch.set(doc(db, 'users', referrerUid, 'order_refs', rewardOrderId), {
    orderId: rewardOrderId,
    userId: referrerUid,
    createdAt: serverTimestamp(),
  });
  await rewardBatch.commit();

  return rewardTitle;
}

export async function creditOrderReferralCommission(input: {
  order: Order;
  orderInr: number;
  commissionPercent: number;
  programEnabled?: boolean;
  rewardEnabled?: boolean;
  rewardRequiredInvites?: number;
  rewardRequiredBuyers?: number;
  deliverablesMap?: Record<string, string>;
  productsCatalog?: Product[];
}): Promise<{ commissionInr: number; unlockedRewardTitle?: string }> {
  const {
    order,
    orderInr,
    commissionPercent,
    programEnabled = true,
    rewardEnabled = true,
    rewardRequiredInvites = 5,
    rewardRequiredBuyers = 2,
    deliverablesMap,
    productsCatalog,
  } = input;
  const referrerUid = (order.referredByUserId || '').trim();
  if (
    !referrerUid ||
    order.referralCredited ||
    referrerUid === order.userId ||
    orderInr <= 0
  ) {
    return { commissionInr: 0 };
  }

  const effectivePercent = programEnabled ? Math.max(0, commissionPercent) : 0;
  const commissionInr =
    effectivePercent > 0
      ? Math.max(1, Math.round((orderInr * effectivePercent) / 100))
      : 0;
  const summaryRef = doc(db, 'users', referrerUid, 'wallet', 'summary');
  const referrerDocSnap = await getDoc(doc(db, 'users', referrerUid));
  if (!referrerDocSnap.exists()) return { commissionInr: 0 };
  const rd = referrerDocSnap.data();

  const summarySnap = await getDoc(summaryRef);
  const cur = summarySnap.exists()
    ? mapWalletSummary(referrerUid, summarySnap.data())
    : emptyWalletSummary(referrerUid);

  const referralRecordRef = doc(
    db,
    'users',
    referrerUid,
    'referrals',
    order.userId
  );
  const refRecSnap = await getDoc(referralRecordRef);

  const primaryItem =
    order.items.find((it) => it.pricePkr > 0) || order.items[0];
  const lastProductId = primaryItem?.productId
    ? clampStr(primaryItem.productId, 128)
    : '';
  const lastProductTitle = primaryItem?.title
    ? clampStr(primaryItem.title, 140)
    : '';

  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    referralCommissionInr: commissionInr,
    referralCredited: true,
    updatedAt: serverTimestamp(),
  });

  if (refRecSnap.exists()) {
    const existingRec = refRecSnap.data();
    const updatePayload: Record<string, unknown> = {
      ordersCount: Math.max(0, Math.round(Number(existingRec.ordersCount) || 0)) + 1,
      totalOrderInr:
        Math.round(((Number(existingRec.totalOrderInr) || 0) + orderInr) * 100) /
        100,
      totalCommissionInr:
        Math.round(
          ((Number(existingRec.totalCommissionInr) || 0) + commissionInr) * 100
        ) / 100,
      updatedAt: serverTimestamp(),
    };
    if (lastProductId) updatePayload.lastProductId = lastProductId;
    if (lastProductTitle) updatePayload.lastProductTitle = lastProductTitle;
    batch.update(referralRecordRef, updatePayload);
  } else {
    const safeCode = normalizeReferralCode(
      order.referredByCode || String(rd.username || '') || 'member'
    );
    const recPayload: Record<string, unknown> = {
      referredUserId: order.userId,
      referredName: clampStr(order.buyerName || order.buyerUsername || 'Buyer', 60),
      referralCode: safeCode.length >= 3 ? safeCode : 'member',
      referrerUserId: referrerUid,
      ordersCount: 1,
      totalOrderInr: Math.round(orderInr * 100) / 100,
      totalCommissionInr: commissionInr,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (order.buyerUsername) {
      recPayload.referredUsername = clampStr(order.buyerUsername, 40);
    }
    if (lastProductId) recPayload.lastProductId = lastProductId;
    if (lastProductTitle) recPayload.lastProductTitle = lastProductTitle;
    batch.set(referralRecordRef, recPayload);
  }

  if (commissionInr > 0) {
    const txId = generateWalletTxId();
    batch.set(summaryRef, {
      userId: referrerUid,
      balanceInr: Math.round((cur.balanceInr + commissionInr) * 100) / 100,
      totalDepositedInr: cur.totalDepositedInr,
      totalWithdrawnInr: cur.totalWithdrawnInr,
      totalReferralEarnedInr:
        Math.round((cur.totalReferralEarnedInr + commissionInr) * 100) / 100,
      referralCount: cur.referralCount + 1,
      updatedAt: serverTimestamp(),
    });

    const txData: Record<string, unknown> = {
      id: txId,
      userId: referrerUid,
      userName: clampStr(String(rd.name || rd.username || 'Member'), 100),
      type: 'referral_commission',
      status: 'Approved',
      direction: 'credit',
      amountInr: commissionInr,
      method: 'Referral',
      reference: order.id,
      sourceOrderId: order.id,
      note: `${effectivePercent}% referral bonus from order ${order.id} (${order.buyerUsername ? `@${order.buyerUsername}` : order.buyerName} · ₹${orderInr.toLocaleString('en-IN')})`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (rd.username) txData.username = clampStr(String(rd.username), 40);
    if (rd.contact) txData.userContact = clampStr(String(rd.contact), 120);

    batch.set(doc(db, 'wallet_transactions', txId), txData);
    batch.set(doc(db, 'users', referrerUid, 'wallet_refs', txId), {
      txId,
      userId: referrerUid,
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();

  let unlockedRewardTitle: string | undefined;
  try {
    unlockedRewardTitle = await maybeGrantReferralFreePredictor({
      referrerUid,
      referrerData: rd,
      currentOrder: order,
      primaryItem,
      rewardEnabled,
      requiredInvites: rewardRequiredInvites,
      requiredBuyers: rewardRequiredBuyers,
      deliverablesMap,
      productsCatalog,
    });
  } catch {
    // Do not fail commission/order approval if auto-reward creation encounters a transient error
  }

  return { commissionInr, unlockedRewardTitle };
}

export async function debitWalletForApprovedOrder(input: {
  order: Order;
  amountInr: number;
}): Promise<boolean> {
  const { order, amountInr } = input;
  if (order.paymentMethod !== 'Wallet' || amountInr <= 0 || !order.userId) {
    return false;
  }

  const summaryRef = doc(db, 'users', order.userId, 'wallet', 'summary');
  const [summarySnap, userSnap] = await Promise.all([
    getDoc(summaryRef),
    getDoc(doc(db, 'users', order.userId)),
  ]);

  if (!userSnap.exists()) {
    throw new Error('Member account not found for this wallet order.');
  }

  // Idempotency check: skip if already debited for this orderId (single-field query to avoid composite index)
  const { getDocs } = await import('firebase/firestore');
  const existingSnap = await getDocs(
    query(
      collection(db, 'wallet_transactions'),
      where('sourceOrderId', '==', order.id),
      limit(10)
    )
  );
  if (existingSnap.docs.some((d) => d.data().direction === 'debit')) {
    return false;
  }

  const cur = summarySnap.exists()
    ? mapWalletSummary(order.userId, summarySnap.data())
    : emptyWalletSummary(order.userId);

  if (cur.balanceInr < amountInr) {
    throw new Error(
      `Insufficient wallet balance (Available: ₹${cur.balanceInr.toLocaleString('en-IN')}, Order: ₹${amountInr.toLocaleString('en-IN')}).`
    );
  }

  const txId = generateWalletTxId();
  const ud = userSnap.data() as Record<string, unknown>;
  const batch = writeBatch(db);

  batch.set(summaryRef, {
    userId: order.userId,
    balanceInr: Math.round((cur.balanceInr - amountInr) * 100) / 100,
    totalDepositedInr: cur.totalDepositedInr,
    totalWithdrawnInr:
      Math.round((cur.totalWithdrawnInr + amountInr) * 100) / 100,
    totalReferralEarnedInr: cur.totalReferralEarnedInr,
    referralCount: cur.referralCount,
    updatedAt: serverTimestamp(),
  });

  const txData: Record<string, unknown> = {
    id: txId,
    userId: order.userId,
    userName: clampStr(String(ud.name || order.buyerName || 'Member'), 100),
    type: 'admin_adjustment',
    status: 'Approved',
    direction: 'debit',
    amountInr,
    method: 'Admin',
    reference: order.id,
    sourceOrderId: order.id,
    note: `Wallet payment approved for order ${order.id}`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (ud.username) txData.username = clampStr(String(ud.username), 40);
  if (ud.contact) txData.userContact = clampStr(String(ud.contact), 120);

  batch.set(doc(db, 'wallet_transactions', txId), txData);
  batch.set(doc(db, 'users', order.userId, 'wallet_refs', txId), {
    txId,
    userId: order.userId,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return true;
}
