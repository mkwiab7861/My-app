import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_DEPOSIT_INVITE_CODE,
  DEFAULT_DEPOSIT_INVITE_URL,
  DEFAULT_REQUIRED_DEPOSIT_AMOUNT,
  DepositGateClaim,
  DepositGateStatus,
  DepositGateVerificationSource,
  Product,
  UserProfile,
} from '../types/store';
import { isVaultUserId } from './firestoreStore';

// NOTE: Only unguessable claim ID *pointers* are cached here for guest/vault re-lookup.
// Unlock state and download links are NEVER trusted from localStorage or URL params;
// they are ALWAYS verified directly against Firestore.
const CLAIM_POINTERS_KEY = 'awe_dgate_claim_ids_v1';

export function normalizeHttpsUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 500);
  } catch {
    return '';
  }
}

export function normalizeInviteCode(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
  return cleaned.slice(0, 40);
}

export interface ProductGateConfig {
  enabled: boolean;
  requiredDepositAmount: number;
  inviteUrl: string;
  inviteCode: string;
}

export function resolveProductGateConfig(product: Product): ProductGateConfig {
  const inviteUrl =
    normalizeHttpsUrl(product.depositInviteUrl) || DEFAULT_DEPOSIT_INVITE_URL;
  const inviteCode =
    normalizeInviteCode(product.depositInviteCode) || DEFAULT_DEPOSIT_INVITE_CODE;
  const rawReq = Number(product.requiredDepositAmount);
  const requiredDepositAmount =
    Number.isFinite(rawReq) && rawReq >= 1
      ? Math.round(rawReq)
      : DEFAULT_REQUIRED_DEPOSIT_AMOUNT;
  return {
    enabled: Boolean(product.depositGateEnabled),
    requiredDepositAmount,
    inviteUrl,
    inviteCode,
  };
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
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

export function generateDepositClaimId(): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `DGC-${y}${m}${d}-${hex}`;
}

function readClaimPointers(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CLAIM_POINTERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && /^DGC-[0-9]{6}-[a-f0-9]{16}$/.test(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveClaimPointer(productId: string, claimId: string): void {
  if (!/^DGC-[0-9]{6}-[a-f0-9]{16}$/.test(claimId)) return;
  try {
    const map = readClaimPointers();
    map[productId] = claimId;
    localStorage.setItem(CLAIM_POINTERS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage failures
  }
}

function mapClaimDoc(id: string, d: Record<string, unknown>): DepositGateClaim {
  return {
    id: String(d.id || id),
    userId: String(d.userId || ''),
    userName: String(d.userName || 'Visitor'),
    userEmailOrPhone: String(d.userEmailOrPhone || ''),
    productId: String(d.productId || ''),
    productTitle: String(d.productTitle || 'Product'),
    inviteCode: String(d.inviteCode || DEFAULT_DEPOSIT_INVITE_CODE),
    inviteUrl: String(d.inviteUrl || DEFAULT_DEPOSIT_INVITE_URL),
    requiredDepositAmount: Number(d.requiredDepositAmount || DEFAULT_REQUIRED_DEPOSIT_AMOUNT),
    platformUid: String(d.platformUid || ''),
    claimedDepositAmount: Number(d.claimedDepositAmount || 0),
    transactionRef: d.transactionRef ? String(d.transactionRef) : undefined,
    screenshotUrl:
      typeof d.screenshotUrl === 'string' && d.screenshotUrl.startsWith('data:image/')
        ? d.screenshotUrl
        : undefined,
    status: (d.status as DepositGateStatus) || 'PENDING_VERIFICATION',
    verificationSource: (d.verificationSource as DepositGateVerificationSource) || 'manual',
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : undefined,
    verifiedAt: d.verifiedAt ? String(d.verifiedAt) : undefined,
    verifiedBy: d.verifiedBy ? String(d.verifiedBy) : undefined,
    unlockedDownloadUrl:
      typeof d.unlockedDownloadUrl === 'string' && d.unlockedDownloadUrl.trim()
        ? d.unlockedDownloadUrl.trim()
        : undefined,
    attemptCount: Math.max(1, Math.round(Number(d.attemptCount) || 1)),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export interface DepositGateServerConfig {
  defaultInviteUrl: string;
  defaultInviteCode: string;
  defaultRequiredDepositAmount: number;
  externalApiConfigured: boolean;
  webhookConfigured: boolean;
  appsScriptConfigured: boolean;
}

export async function fetchDepositGateServerConfig(): Promise<DepositGateServerConfig | null> {
  try {
    const resp = await fetch('/api/deposit-gate/config');
    if (!resp.ok) return null;
    return (await resp.json()) as DepositGateServerConfig;
  } catch {
    return null;
  }
}

export interface SubmitClaimResult {
  claim: DepositGateClaim;
  mode: 'api' | 'webhook' | 'manual';
  disclaimer?: string;
  serverMessage?: string;
}

export async function fetchClaimByIdFromCloud(
  claimId: string
): Promise<DepositGateClaim | null> {
  if (!/^DGC-[0-9]{6}-[a-f0-9]{16}$/.test(claimId)) return null;
  try {
    const snap = await getDoc(doc(db, 'deposit_gate_claims', claimId));
    if (!snap.exists()) return null;
    return mapClaimDoc(snap.id, snap.data());
  } catch {
    return null;
  }
}

export async function submitDepositGateClaim(input: {
  product: Product;
  user: UserProfile | null;
  guestId: string;
  platformUid: string;
  claimedDepositAmount: number;
  transactionRef?: string;
  screenshotUrl?: string;
  userEmailOrPhone: string;
  existingClaim?: DepositGateClaim | null;
}): Promise<SubmitClaimResult> {
  const { product, user, guestId, existingClaim } = input;
  const gate = resolveProductGateConfig(product);
  const userId = user?.id || guestId;
  const userName = clampStr(user?.name || user?.username || input.userEmailOrPhone, 100) || 'Member';
  const platformUid = clampStr(input.platformUid, 80);
  const userEmailOrPhone = clampStr(input.userEmailOrPhone, 140);
  const transactionRef = clampStr(input.transactionRef, 120);
  const claimedDepositAmount = Number(input.claimedDepositAmount);

  if (platformUid.length < 2) {
    throw new Error('Please enter your valid Platform User ID / UID.');
  }
  if (userEmailOrPhone.length < 3) {
    throw new Error('Please enter your store email, WhatsApp, or Telegram contact.');
  }
  if (
    !Number.isFinite(claimedDepositAmount) ||
    claimedDepositAmount < gate.requiredDepositAmount
  ) {
    throw new Error(
      `Minimum deposit required is ${gate.requiredDepositAmount.toLocaleString('en-US')}.`
    );
  }
  if (!gate.enabled) {
    throw new Error('Deposit gate is not enabled on this product.');
  }

  const validScreenshot =
    input.screenshotUrl &&
    /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(input.screenshotUrl) &&
    input.screenshotUrl.length <= 140000
      ? input.screenshotUrl
      : undefined;

  const isResubmit = Boolean(existingClaim && existingClaim.status === 'REJECTED');
  const claimId = isResubmit && existingClaim ? existingClaim.id : generateDepositClaimId();
  const nextAttempt = isResubmit && existingClaim ? Math.min(20, existingClaim.attemptCount + 1) : 1;

  if (isResubmit && existingClaim) {
    const patch: Record<string, unknown> = {
      platformUid,
      claimedDepositAmount,
      userEmailOrPhone,
      userName,
      status: 'PENDING_VERIFICATION',
      verificationSource: 'manual',
      rejectionReason: '',
      verifiedAt: '',
      verifiedBy: '',
      unlockedDownloadUrl: '',
      attemptCount: nextAttempt,
      updatedAt: serverTimestamp(),
    };
    if (transactionRef) patch.transactionRef = transactionRef;
    if (validScreenshot) patch.screenshotUrl = validScreenshot;
    try {
      await updateDoc(doc(db, 'deposit_gate_claims', claimId), patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `deposit_gate_claims/${claimId}`);
    }
  } else {
    const payload: Record<string, unknown> = {
      id: claimId,
      userId,
      userName,
      userEmailOrPhone,
      productId: clampStr(product.id, 128),
      productTitle: clampStr(product.title, 140),
      inviteCode: gate.inviteCode,
      inviteUrl: gate.inviteUrl,
      requiredDepositAmount: gate.requiredDepositAmount,
      platformUid,
      claimedDepositAmount,
      status: 'PENDING_VERIFICATION',
      verificationSource: 'manual',
      attemptCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (transactionRef) payload.transactionRef = transactionRef;
    if (validScreenshot) payload.screenshotUrl = validScreenshot;
    try {
      await setDoc(doc(db, 'deposit_gate_claims', claimId), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `deposit_gate_claims/${claimId}`);
    }
  }

  saveClaimPointer(product.id, claimId);

  // Notify backend verification API (checks optional automated API or cached webhook receipt)
  let mode: 'api' | 'webhook' | 'manual' = 'manual';
  let disclaimer: string | undefined;
  let serverMessage: string | undefined;
  try {
    const resp = await fetch('/api/deposit-gate/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        claimId,
        userId,
        productId: product.id,
        inviteCode: gate.inviteCode,
        platformUid,
        claimedDepositAmount,
        requiredDepositAmount: gate.requiredDepositAmount,
        transactionRef,
      }),
    });
    if (resp.ok) {
      const json = (await resp.json()) as {
        mode?: 'api' | 'webhook' | 'manual';
        disclaimer?: string;
        message?: string;
      };
      if (json.mode) mode = json.mode;
      disclaimer = json.disclaimer;
      serverMessage = json.message;
    }
  } catch {
    disclaimer =
      'Verification API is temporarily unreachable. Your claim is safely saved in the admin queue as PENDING_VERIFICATION.';
  }

  const authoritative = await fetchClaimByIdFromCloud(claimId);
  const claim: DepositGateClaim = authoritative || {
    id: claimId,
    userId,
    userName,
    userEmailOrPhone,
    productId: product.id,
    productTitle: product.title,
    inviteCode: gate.inviteCode,
    inviteUrl: gate.inviteUrl,
    requiredDepositAmount: gate.requiredDepositAmount,
    platformUid,
    claimedDepositAmount,
    transactionRef: transactionRef || undefined,
    screenshotUrl: validScreenshot,
    status: 'PENDING_VERIFICATION',
    verificationSource: 'manual',
    attemptCount: nextAttempt,
    createdAt: new Date().toISOString(),
  };

  return { claim, mode, disclaimer, serverMessage };
}

export function subscribeUserDepositClaims(
  user: UserProfile | null,
  onClaims: (byProductId: Record<string, DepositGateClaim>) => void
): () => void {
  let cancelled = false;
  const pointers = readClaimPointers();

  // For vault/guest users, fetch each saved claim ID directly from Firestore (server-authoritative)
  const hydratePointers = async () => {
    const entries = Object.entries(pointers);
    if (entries.length === 0) {
      if (!cancelled) onClaims({});
      return;
    }
    const results = await Promise.all(
      entries.map(async ([productId, claimId]) => {
        const claim = await fetchClaimByIdFromCloud(claimId);
        return claim ? ([productId, claim] as const) : null;
      })
    );
    if (cancelled) return;
    const map: Record<string, DepositGateClaim> = {};
    for (const pair of results) {
      if (pair) {
        map[pair[0]] = pair[1];
      }
    }
    onClaims(map);
  };

  if (!user || isVaultUserId(user.id)) {
    void hydratePointers();
    return () => {
      cancelled = true;
    };
  }

  const q = query(
    collection(db, 'deposit_gate_claims'),
    where('userId', '==', user.id),
    limit(100)
  );
  const unsub = onSnapshot(
    q,
    (snap) => {
      const map: Record<string, DepositGateClaim> = {};
      const sorted = snap.docs
        .map((d) => mapClaimDoc(d.id, d.data()))
        .sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt).getTime() -
            new Date(a.updatedAt || a.createdAt).getTime()
        );
      for (const claim of sorted) {
        if (!map[claim.productId]) {
          map[claim.productId] = claim;
          saveClaimPointer(claim.productId, claim.id);
        }
      }
      onClaims(map);
    },
    () => {
      void hydratePointers();
    }
  );

  return () => {
    cancelled = true;
    unsub();
  };
}

export function subscribeAdminDepositClaims(
  onClaims: (claims: DepositGateClaim[]) => void,
  onSyncError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'deposit_gate_claims'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapClaimDoc(d.id, d.data()));
      list.sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      );
      onClaims(list);
    },
    (error) => {
      if (onSyncError) {
        try {
          handleFirestoreError(error, OperationType.LIST, 'deposit_gate_claims');
        } catch (e) {
          onSyncError(e as Error);
        }
      }
    }
  );
}

export interface WebhookReceipt {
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

export async function fetchAdminWebhookReceipts(): Promise<WebhookReceipt[]> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (!idToken) return [];
  try {
    const resp = await fetch('/api/deposit-gate/webhook-receipts', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { receipts?: WebhookReceipt[] };
    return Array.isArray(json.receipts) ? json.receipts : [];
  } catch {
    return [];
  }
}

export async function decideDepositGateClaimAsAdmin(input: {
  claim: DepositGateClaim;
  decision: 'APPROVE' | 'REJECT';
  verifiedByEmail: string;
  reason?: string;
  source?: DepositGateVerificationSource;
}): Promise<void> {
  const { claim, decision, verifiedByEmail } = input;
  const reason = clampStr(input.reason, 300);

  if (decision === 'REJECT' && !reason) {
    throw new Error('Please enter a clear rejection reason so the user can re-submit.');
  }
  if (
    decision === 'APPROVE' &&
    claim.claimedDepositAmount < claim.requiredDepositAmount
  ) {
    throw new Error(
      `Claimed deposit (${claim.claimedDepositAmount}) is below required (${claim.requiredDepositAmount}).`
    );
  }

  // Call backend decision endpoint for owner token verification, audit receipt, and optional Apps Script mirror
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Owner Google sign-in is required to approve or reject claims.');
  }
  const resp = await fetch('/api/deposit-gate/admin/decision', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      claimId: claim.id,
      userId: claim.userId,
      productId: claim.productId,
      inviteCode: claim.inviteCode,
      decision,
      depositAmount: claim.claimedDepositAmount,
      requiredDepositAmount: claim.requiredDepositAmount,
      reason,
    }),
  });
  if (!resp.ok) {
    const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || 'Server rejected the admin decision.');
  }

  // Automatically fetch protected deliverable download link on APPROVE so user immediately unlocks product access
  let unlockedDownloadUrl = '';
  if (decision === 'APPROVE') {
    try {
      const delivSnap = await getDoc(doc(db, 'product_deliverables', claim.productId));
      if (delivSnap.exists()) {
        const raw = String(delivSnap.data().downloadUrl || '').trim();
        if (/^https?:\/\//i.test(raw)) {
          unlockedDownloadUrl = raw.slice(0, 1000);
        }
      }
      if (!unlockedDownloadUrl) {
        const prodSnap = await getDoc(doc(db, 'products', claim.productId));
        if (prodSnap.exists()) {
          const freeUrl = String(prodSnap.data().freeDownloadUrl || '').trim();
          if (/^https?:\/\//i.test(freeUrl)) {
            unlockedDownloadUrl = freeUrl.slice(0, 1000);
          }
        }
      }
    } catch {
      // Non-fatal; admin can still approve and user sees unlocked product button
    }
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> =
    decision === 'APPROVE'
      ? {
          status: 'VERIFIED',
          verificationSource: input.source || 'admin',
          rejectionReason: '',
          verifiedAt: nowIso,
          verifiedBy: clampStr(verifiedByEmail, 120) || 'Admin',
          unlockedDownloadUrl,
          updatedAt: serverTimestamp(),
        }
      : {
          status: 'REJECTED',
          verificationSource: input.source || 'admin',
          rejectionReason: reason,
          verifiedAt: nowIso,
          verifiedBy: clampStr(verifiedByEmail, 120) || 'Admin',
          unlockedDownloadUrl: '',
          updatedAt: serverTimestamp(),
        };

  try {
    await updateDoc(doc(db, 'deposit_gate_claims', claim.id), patch);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `deposit_gate_claims/${claim.id}`
    );
  }
}

export async function deleteDepositClaimAsAdmin(claimId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'deposit_gate_claims', claimId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `deposit_gate_claims/${claimId}`
    );
  }
}

export interface AppsScriptTemplate {
  sheetName: string;
  headers: string[];
  code: string;
}

export async function fetchAppsScriptTemplate(): Promise<AppsScriptTemplate | null> {
  try {
    const resp = await fetch('/api/deposit-gate/apps-script-template');
    if (!resp.ok) return null;
    return (await resp.json()) as AppsScriptTemplate;
  } catch {
    return null;
  }
}

export async function toggleProductDepositGateInFirestore(input: {
  productId: string;
  enabled: boolean;
  requiredDepositAmount?: number;
  inviteUrl?: string;
  inviteCode?: string;
}): Promise<void> {
  const path = `products/${input.productId}`;
  const reqAmount = Math.max(
    1,
    Math.min(
      10000000,
      Math.round(Number(input.requiredDepositAmount) || DEFAULT_REQUIRED_DEPOSIT_AMOUNT)
    )
  );
  const cleanUrl =
    normalizeHttpsUrl(input.inviteUrl) || DEFAULT_DEPOSIT_INVITE_URL;
  const cleanCode =
    normalizeInviteCode(input.inviteCode) || DEFAULT_DEPOSIT_INVITE_CODE;

  try {
    await updateDoc(doc(db, 'products', input.productId), {
      depositGateEnabled: Boolean(input.enabled),
      requiredDepositAmount: reqAmount,
      depositInviteUrl: cleanUrl,
      depositInviteCode: cleanCode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

