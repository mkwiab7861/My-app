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
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DemoTestSession,
  DemoTestStatus,
  DemoTestUserKind,
  Product,
  ProductFormat,
  UserProfile,
} from '../types/store';
import { isVaultUserId } from './firestoreStore';

export const DEMO_DURATION_SECONDS = 180; // 3 minutes max per demo
export const DEMO_MAX_WINS = 4; // auto-lock after 4 demo wins
const LOCAL_DEMO_STORAGE_KEY = 'awe_demo_sessions_v1';

export function normalizeDemoPredictorUrl(raw?: string): string {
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

export function resolveProductDemoPredictorUrl(product: Product): {
  url: string;
  origin: string;
  source: 'configured' | 'free';
} | null {
  const configured = normalizeDemoPredictorUrl(product.demoPredictorUrl);
  if (configured) {
    try {
      return {
        url: configured,
        origin: new URL(configured).origin,
        source: 'configured',
      };
    } catch {
      return null;
    }
  }
  if (product.isFree && product.downloadUrl) {
    const freeUrl = normalizeDemoPredictorUrl(product.downloadUrl);
    if (
      freeUrl &&
      !/\.(apk|pdf|zip|rar|7z|mp4|webm|mov)(\?|$)/i.test(freeUrl)
    ) {
      try {
        return {
          url: freeUrl,
          origin: new URL(freeUrl).origin,
          source: 'free',
        };
      } catch {
        return null;
      }
    }
  }
  return null;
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

export function buildDemoSessionId(userId: string, productId: string): string {
  return `${userId.trim()}__${productId.trim()}`;
}

export function getDeviceHint(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua)
    ? 'iPad'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS X/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Device';
  const browser = /Telegram/i.test(ua)
    ? 'Telegram'
    : /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua) && !/Edg\//i.test(ua)
    ? 'Chrome'
    : /Safari/i.test(ua) && !/Chrome/i.test(ua)
    ? 'Safari'
    : /Firefox/i.test(ua)
    ? 'Firefox'
    : 'Browser';
  return clampStr(`${os} · ${browser}`, 160);
}

function readLocalDemoMap(): Record<string, DemoTestSession> {
  try {
    const raw = localStorage.getItem(LOCAL_DEMO_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, DemoTestSession>;
  } catch {
    return {};
  }
}

function writeLocalDemoMap(map: Record<string, DemoTestSession>): void {
  try {
    localStorage.setItem(LOCAL_DEMO_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalDemoSessionsForUser(
  userId: string
): Record<string, DemoTestSession> {
  const all = readLocalDemoMap();
  const out: Record<string, DemoTestSession> = {};
  for (const session of Object.values(all)) {
    if (session && session.userId === userId && session.productId) {
      out[session.productId] = session;
    }
  }
  return out;
}

export function saveLocalDemoSession(session: DemoTestSession): void {
  const all = readLocalDemoMap();
  all[session.id] = session;
  writeLocalDemoMap(all);
}

export function removeLocalDemoSession(sessionId: string): void {
  const all = readLocalDemoMap();
  if (sessionId in all) {
    delete all[sessionId];
    writeLocalDemoMap(all);
  }
}

function mapDemoDoc(docId: string, d: Record<string, unknown>): DemoTestSession {
  return {
    id: String(d.id || docId),
    userId: String(d.userId || ''),
    userKind: (d.userKind as DemoTestUserKind) || 'guest',
    userName: String(d.userName || 'Visitor'),
    username: d.username ? String(d.username) : undefined,
    userContact: d.userContact ? String(d.userContact) : undefined,
    productId: String(d.productId || ''),
    productTitle: String(d.productTitle || 'Predictor'),
    productFormat: (d.productFormat as ProductFormat) || 'HTML',
    status: (d.status as DemoTestStatus) || 'active',
    winsShown: Math.max(0, Math.min(DEMO_MAX_WINS, Math.round(Number(d.winsShown) || 0))),
    maxWins: DEMO_MAX_WINS,
    durationSeconds: DEMO_DURATION_SECONDS,
    startedAt: timestampToIso(d.startedAt),
    endsAt:
      typeof d.endsAt === 'string' && d.endsAt.trim()
        ? d.endsAt
        : new Date(Date.now() + DEMO_DURATION_SECONDS * 1000).toISOString(),
    completedAt: typeof d.completedAt === 'string' && d.completedAt.trim() ? d.completedAt : undefined,
    deviceHint: d.deviceHint ? String(d.deviceHint) : undefined,
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function resolveDemoUiState(
  session?: DemoTestSession | null
): 'available' | 'active' | 'used' {
  if (!session) return 'available';
  if (session.status === 'completed' || session.status === 'expired') {
    return 'used';
  }
  if (session.winsShown >= session.maxWins) return 'used';
  const endsMs = new Date(session.endsAt).getTime();
  if (Number.isFinite(endsMs) && Date.now() >= endsMs) return 'used';
  return 'active';
}

export async function fetchDemoSessionFromCloud(
  userId: string,
  productId: string
): Promise<DemoTestSession | null> {
  if (!userId || !productId) return null;
  const sessionId = buildDemoSessionId(userId, productId);
  if (sessionId.length > 128) {
    const local = loadLocalDemoSessionsForUser(userId)[productId];
    return local || null;
  }
  try {
    const snap = await getDoc(doc(db, 'demo_test_sessions', sessionId));
    if (!snap.exists()) return null;
    const mapped = mapDemoDoc(snap.id, snap.data());
    saveLocalDemoSession(mapped);
    return mapped;
  } catch {
    return loadLocalDemoSessionsForUser(userId)[productId] || null;
  }
}

export async function startOrResumeDemoSession(input: {
  user: UserProfile | null;
  guestId: string;
  product: Product;
}): Promise<DemoTestSession> {
  const { user, guestId, product } = input;
  const userId = user?.id || guestId;
  const userKind: DemoTestUserKind = user
    ? isVaultUserId(user.id)
      ? 'vault'
      : 'google'
    : 'guest';
  const userName = clampStr(
    user?.name || user?.username || 'Guest Visitor',
    100
  );
  const username = user?.username ? clampStr(user.username, 40) : undefined;
  const userContact = clampStr(user?.email || user?.contact || '', 120) || undefined;
  const sessionId = buildDemoSessionId(userId, product.id);
  const deviceHint = getDeviceHint();

  // 1) Check local cache first to prevent instant double-starts
  const cachedLocal = loadLocalDemoSessionsForUser(userId)[product.id];

  // 2) Check authoritative Firestore record if ID fits Firestore rules
  let existingCloud: DemoTestSession | null = null;
  if (sessionId.length <= 128) {
    existingCloud = await fetchDemoSessionFromCloud(userId, product.id);
  }

  const existing = existingCloud || cachedLocal;
  if (existing) {
    const endsMs = new Date(existing.endsAt).getTime();
    if (
      existing.status === 'active' &&
      ((Number.isFinite(endsMs) && Date.now() >= endsMs) ||
        existing.winsShown >= existing.maxWins)
    ) {
      const nextStatus: DemoTestStatus =
        existing.winsShown >= existing.maxWins ? 'completed' : 'expired';
      return updateDemoSessionProgress({
        session: existing,
        winsShown: existing.winsShown,
        status: nextStatus,
      });
    }
    saveLocalDemoSession(existing);
    return existing;
  }

  const nowMs = Date.now();
  const startedIso = new Date(nowMs).toISOString();
  const endsIso = new Date(nowMs + DEMO_DURATION_SECONDS * 1000).toISOString();

  const localRecord: DemoTestSession = {
    id: sessionId,
    userId,
    userKind,
    userName,
    ...(username ? { username } : {}),
    ...(userContact ? { userContact } : {}),
    productId: product.id,
    productTitle: clampStr(product.title, 140),
    productFormat: product.format,
    status: 'active',
    winsShown: 0,
    maxWins: DEMO_MAX_WINS,
    durationSeconds: DEMO_DURATION_SECONDS,
    startedAt: startedIso,
    endsAt: endsIso,
    deviceHint,
    updatedAt: startedIso,
  };

  if (sessionId.length <= 128) {
    const payload: Record<string, unknown> = {
      id: sessionId,
      userId,
      userKind,
      userName,
      productId: product.id,
      productTitle: clampStr(product.title, 140),
      productFormat: product.format,
      status: 'active',
      winsShown: 0,
      maxWins: DEMO_MAX_WINS,
      durationSeconds: DEMO_DURATION_SECONDS,
      startedAt: serverTimestamp(),
      endsAt: endsIso,
      deviceHint,
      updatedAt: serverTimestamp(),
    };
    if (username) payload.username = username;
    if (userContact) payload.userContact = userContact;

    try {
      await setDoc(doc(db, 'demo_test_sessions', sessionId), payload);
    } catch {
      // If a concurrent start created the doc first, read and honor the existing one!
      const fallback = await fetchDemoSessionFromCloud(userId, product.id);
      if (fallback) {
        saveLocalDemoSession(fallback);
        return fallback;
      }
      // Otherwise continue with local lock so the user can never abuse offline retries
    }
  }

  saveLocalDemoSession(localRecord);
  return localRecord;
}

export async function updateDemoSessionProgress(input: {
  session: DemoTestSession;
  winsShown: number;
  status: DemoTestStatus;
}): Promise<DemoTestSession> {
  const { session } = input;
  const clampedWins = Math.max(
    session.winsShown,
    Math.min(DEMO_MAX_WINS, Math.round(input.winsShown))
  );
  const effectiveStatus: DemoTestStatus =
    session.status === 'completed' || session.status === 'expired'
      ? session.status
      : clampedWins >= DEMO_MAX_WINS
      ? 'completed'
      : input.status;

  const nowIso = new Date().toISOString();
  const completedAt =
    effectiveStatus === 'active'
      ? undefined
      : session.completedAt || nowIso;

  const updated: DemoTestSession = {
    ...session,
    winsShown: clampedWins,
    status: effectiveStatus,
    ...(completedAt ? { completedAt } : {}),
    updatedAt: nowIso,
  };

  saveLocalDemoSession(updated);

  if (session.id.length <= 128 && session.status === 'active') {
    const patch: Record<string, unknown> = {
      winsShown: clampedWins,
      status: effectiveStatus,
      updatedAt: serverTimestamp(),
    };
    if (completedAt) {
      patch.completedAt = completedAt;
    }
    try {
      await updateDoc(doc(db, 'demo_test_sessions', session.id), patch);
    } catch {
      // Keep local lock intact; UI remains locked
    }
  }

  return updated;
}

export function subscribeUserDemoSessions(
  user: UserProfile | null,
  guestId: string,
  onSessions: (byProductId: Record<string, DemoTestSession>) => void
): () => void {
  const userId = user?.id || guestId;
  const localMap = loadLocalDemoSessionsForUser(userId);
  onSessions(localMap);

  // Only Google-authenticated users can run a Firestore list query scoped to their UID
  if (!user || isVaultUserId(user.id)) {
    return () => undefined;
  }

  const q = query(
    collection(db, 'demo_test_sessions'),
    where('userId', '==', user.id),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const merged: Record<string, DemoTestSession> = {
        ...loadLocalDemoSessionsForUser(user.id),
      };
      for (const docSnap of snap.docs) {
        const mapped = mapDemoDoc(docSnap.id, docSnap.data());
        saveLocalDemoSession(mapped);
        merged[mapped.productId] = mapped;
      }
      onSessions(merged);
    },
    () => {
      onSessions(loadLocalDemoSessionsForUser(user.id));
    }
  );
}

export function subscribeAdminDemoSessions(
  onSessions: (sessions: DemoTestSession[]) => void,
  onSyncError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'demo_test_sessions'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapDemoDoc(d.id, d.data()));
      list.sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      );
      onSessions(list);
    },
    (error) => {
      if (onSyncError) {
        try {
          handleFirestoreError(error, OperationType.LIST, 'demo_test_sessions');
        } catch (e) {
          onSyncError(e as Error);
        }
      }
    }
  );
}

export async function deleteDemoSessionAsAdmin(sessionId: string): Promise<void> {
  const path = `demo_test_sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'demo_test_sessions', sessionId));
    removeLocalDemoSession(sessionId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
