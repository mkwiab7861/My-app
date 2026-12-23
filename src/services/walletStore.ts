import {
  collection,
  doc,
  getDoc,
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
  'https://ais-pre-nn2bqexprnzybihcm443ig-1039254637113.asia-east1.run.app';

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  enabled: true,
  commissionPercent: 10,
  minDepositInr: 100,
  minWithdrawInr: 200,
  publicSiteUrl: '',
  note: 'Share your personal referral link. When someone purchases through your link and the order is verified, your commission is added to your wallet balance automatically.',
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
    const normalizedOrigin = parsed.origin.replace('://ais-dev-', '://ais-pre-');
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${normalizedOrigin}${cleanPath}`.slice(0, 240);
  } catch {
    return '';
  }
}

export function resolvePublicSiteBaseUrl(configuredUrl?: string): string {
  const fromConfig = sanitizePublicSiteUrl(configuredUrl);
  if (fromConfig) return fromConfig;

  if (typeof window !== 'undefined' && window.location?.origin) {
    const fromWindow = sanitizePublicSiteUrl(window.location.origin);
    if (fromWindow) return fromWindow;
  }

  return DEFAULT_PUBLIC_SITE_URL;
}

export function buildProductShareUrl(input: {
  productId: string;
  configuredSiteUrl?: string;
  referralCode?: string | null;
}): string {
  const base = resolvePublicSiteBaseUrl(input.configuredSiteUrl).replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('p', input.productId.trim());
  const ref = normalizeReferralCode(input.referralCode || '');
  if (ref.length >= 3) {
    params.set('ref', ref);
  }
  return `${base}/?${params.toString()}`;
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
    .slice(0, 30);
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
  const code = deriveUserReferralCode(user);
  const path = `referral_codes/${code}`;
  try {
    const ref = doc(db, 'referral_codes', code);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingOwner = String(snap.data().referrerUserId || '');
      if (existingOwner === user.id) return code;
      // Handle rare collision by appending a deterministic suffix
      const altCode = normalizeReferralCode(
        `${code.slice(0, 20)}_${user.id.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase()}`
      );
      const altRef = doc(db, 'referral_codes', altCode);
      const altSnap = await getDoc(altRef);
      if (!altSnap.exists()) {
        await setDoc(altRef, {
          code: altCode,
          referrerUserId: user.id,
          referrerName: clampStr(user.name || user.username || 'Member', 60),
          createdAt: serverTimestamp(),
        });
      }
      return altCode;
    }
    await setDoc(ref, {
      code,
      referrerUserId: user.id,
      referrerName: clampStr(user.name || user.username || 'Member', 60),
      createdAt: serverTimestamp(),
    });
    return code;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function lookupReferralCode(
  rawCode: string
): Promise<ReferralCodeEntry | null> {
  const code = normalizeReferralCode(rawCode);
  if (code.length < 3 || code.length > 30) return null;
  try {
    const snap = await getDoc(doc(db, 'referral_codes', code));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      code: String(d.code || code),
      referrerUserId: String(d.referrerUserId || ''),
      referrerName: String(d.referrerName || 'Member'),
      createdAt: timestampToIso(d.createdAt),
    };
  } catch {
    return null;
  }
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

export async function creditOrderReferralCommission(input: {
  order: Order;
  orderInr: number;
  commissionPercent: number;
  programEnabled?: boolean;
}): Promise<number> {
  const { order, orderInr, commissionPercent, programEnabled = true } = input;
  const referrerUid = (order.referredByUserId || '').trim();
  if (
    !referrerUid ||
    order.referralCredited ||
    referrerUid === order.userId ||
    orderInr <= 0
  ) {
    return 0;
  }

  const effectivePercent = programEnabled ? Math.max(0, commissionPercent) : 0;
  const commissionInr =
    effectivePercent > 0
      ? Math.max(1, Math.round((orderInr * effectivePercent) / 100))
      : 0;
  const summaryRef = doc(db, 'users', referrerUid, 'wallet', 'summary');
  const referrerDocSnap = await getDoc(doc(db, 'users', referrerUid));
  if (!referrerDocSnap.exists()) return 0;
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

  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    referralCommissionInr: commissionInr,
    referralCredited: true,
    updatedAt: serverTimestamp(),
  });

  if (refRecSnap.exists()) {
    const existingRec = refRecSnap.data();
    batch.update(referralRecordRef, {
      ordersCount: Math.max(0, Math.round(Number(existingRec.ordersCount) || 0)) + 1,
      totalOrderInr:
        Math.round(((Number(existingRec.totalOrderInr) || 0) + orderInr) * 100) /
        100,
      totalCommissionInr:
        Math.round(
          ((Number(existingRec.totalCommissionInr) || 0) + commissionInr) * 100
        ) / 100,
      updatedAt: serverTimestamp(),
    });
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
  return commissionInr;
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
