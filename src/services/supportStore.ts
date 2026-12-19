import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  SupportMessage,
  SupportSender,
  SupportTicket,
  SupportTicketStatus,
} from '../types/store';

const SUPPORT_TICKET_IDS_KEY = 'awe_support_tickets_v1';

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

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

export function isValidSupportTicketId(id: string | undefined | null): boolean {
  return Boolean(id && /^SUP-[0-9]{6}-[a-f0-9]{8}$/.test(id));
}

export function generateSupportTicketId(): string {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `SUP-${yy}${mm}${dd}-${randomHex(4)}`;
}

function generateMessageId(): string {
  return `msg_${Date.now().toString(36)}_${randomHex(4)}`;
}

export function loadSavedSupportTicketIds(): string[] {
  try {
    const raw = localStorage.getItem(SUPPORT_TICKET_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((id) => String(id || '').trim())
      .filter((id) => isValidSupportTicketId(id))
      .slice(0, 40);
  } catch {
    return [];
  }
}

export function saveSupportTicketId(ticketId: string): string[] {
  const clean = ticketId.trim();
  if (!isValidSupportTicketId(clean)) return loadSavedSupportTicketIds();
  const existing = loadSavedSupportTicketIds().filter((id) => id !== clean);
  const next = [clean, ...existing].slice(0, 40);
  try {
    localStorage.setItem(SUPPORT_TICKET_IDS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

function mapTicketDoc(id: string, data: Record<string, unknown>): SupportTicket {
  const statusRaw = String(data.status || 'open');
  const status: SupportTicketStatus =
    statusRaw === 'replied' || statusRaw === 'closed' ? statusRaw : 'open';
  const lastSender: SupportSender =
    data.lastSender === 'admin' ? 'admin' : 'customer';

  return {
    id: String(data.id || id),
    userId: String(data.userId || ''),
    customerName: String(data.customerName || 'Customer'),
    customerContact: data.customerContact
      ? String(data.customerContact)
      : undefined,
    customerEmail: data.customerEmail ? String(data.customerEmail) : undefined,
    customerUsername: data.customerUsername
      ? String(data.customerUsername)
      : undefined,
    orderId: data.orderId ? String(data.orderId) : undefined,
    subject: String(data.subject || 'General Help'),
    status,
    lastMessagePreview: String(data.lastMessagePreview || ''),
    lastSender,
    unreadByAdmin: Boolean(data.unreadByAdmin),
    unreadByCustomer: Boolean(data.unreadByCustomer),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapMessageDoc(
  id: string,
  ticketId: string,
  data: Record<string, unknown>
): SupportMessage {
  return {
    id: String(data.id || id),
    ticketId: String(data.ticketId || ticketId),
    sender: data.sender === 'admin' ? 'admin' : 'customer',
    senderName: String(data.senderName || (data.sender === 'admin' ? 'Support' : 'Customer')),
    text: String(data.text || ''),
    createdAt: timestampToIso(data.createdAt),
  };
}

export interface CreateSupportTicketInput {
  userId: string;
  customerName: string;
  customerContact?: string;
  customerEmail?: string;
  customerUsername?: string;
  orderId?: string;
  subject: string;
  message: string;
}

export async function createSupportTicket(
  input: CreateSupportTicketInput
): Promise<SupportTicket> {
  const ticketId = generateSupportTicketId();
  const messageId = generateMessageId();
  const cleanName = clampStr(input.customerName, 100) || 'Customer';
  const cleanContact = clampStr(input.customerContact, 120);
  const cleanEmail = clampStr(input.customerEmail, 160);
  const cleanUsername = clampStr(input.customerUsername, 40);
  const cleanOrderId = clampStr(input.orderId, 128);
  const cleanSubject = clampStr(input.subject, 120) || 'General Help';
  const cleanMessage = clampStr(input.message, 1500);

  if (!cleanMessage) {
    throw new Error('Please enter your message before sending.');
  }

  const preview = cleanMessage.replace(/\s+/g, ' ').slice(0, 170);

  const ticketDoc: Record<string, unknown> = {
    id: ticketId,
    userId: clampStr(input.userId, 128),
    customerName: cleanName,
    subject: cleanSubject,
    status: 'open',
    lastMessagePreview: preview,
    lastSender: 'customer',
    unreadByAdmin: true,
    unreadByCustomer: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanContact) ticketDoc.customerContact = cleanContact;
  if (cleanEmail) ticketDoc.customerEmail = cleanEmail;
  if (cleanUsername) ticketDoc.customerUsername = cleanUsername;
  if (cleanOrderId) ticketDoc.orderId = cleanOrderId;

  const messageDoc = {
    id: messageId,
    ticketId,
    sender: 'customer',
    senderName: cleanName,
    text: cleanMessage,
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'support_tickets', ticketId), ticketDoc);
    batch.set(
      doc(db, 'support_tickets', ticketId, 'messages', messageId),
      messageDoc
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `support_tickets/${ticketId}`
    );
  }

  saveSupportTicketId(ticketId);
  const nowIso = new Date().toISOString();
  return {
    id: ticketId,
    userId: input.userId,
    customerName: cleanName,
    customerContact: cleanContact || undefined,
    customerEmail: cleanEmail || undefined,
    customerUsername: cleanUsername || undefined,
    orderId: cleanOrderId || undefined,
    subject: cleanSubject,
    status: 'open',
    lastMessagePreview: preview,
    lastSender: 'customer',
    unreadByAdmin: true,
    unreadByCustomer: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function sendSupportMessage(
  ticketId: string,
  sender: SupportSender,
  senderName: string,
  text: string
): Promise<void> {
  const cleanText = clampStr(text, 1500);
  if (!cleanText) return;

  const messageId = generateMessageId();
  const cleanName =
    clampStr(senderName, 100) || (sender === 'admin' ? 'Expert Support' : 'Customer');
  const preview = cleanText.replace(/\s+/g, ' ').slice(0, 170);

  const ticketRef = doc(db, 'support_tickets', ticketId);
  const msgRef = doc(db, 'support_tickets', ticketId, 'messages', messageId);

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, {
      id: messageId,
      ticketId,
      sender,
      senderName: cleanName,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    batch.update(ticketRef, {
      status: sender === 'admin' ? 'replied' : 'open',
      lastMessagePreview: preview,
      lastSender: sender,
      unreadByAdmin: sender === 'customer',
      unreadByCustomer: sender === 'admin',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `support_tickets/${ticketId}/messages/${messageId}`
    );
  }
}

export async function markTicketReadByCustomer(ticketId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      unreadByCustomer: false,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking read marker
  }
}

export async function markTicketReadByAdmin(ticketId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      unreadByAdmin: false,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking read marker
  }
}

export async function updateSupportTicketStatus(
  ticketId: string,
  status: SupportTicketStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      status,
      unreadByAdmin: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `support_tickets/${ticketId}`
    );
  }
}

export async function deleteSupportTicket(ticketId: string): Promise<void> {
  try {
    const msgSnap = await getDocs(
      query(collection(db, 'support_tickets', ticketId, 'messages'), limit(200))
    );
    const batch = writeBatch(db);
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'support_tickets', ticketId));
    await batch.commit();
  } catch (error) {
    try {
      await deleteDoc(doc(db, 'support_tickets', ticketId));
    } catch {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `support_tickets/${ticketId}`
      );
    }
  }
}

export function subscribeAdminSupportTickets(
  onTickets: (tickets: SupportTicket[]) => void,
  onSyncError: (err: Error) => void
): () => void {
  const q = query(collection(db, 'support_tickets'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapTicketDoc(d.id, d.data()));
      list.sort((a, b) => {
        if (a.unreadByAdmin !== b.unreadByAdmin) {
          return a.unreadByAdmin ? -1 : 1;
        }
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      });
      onTickets(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'support_tickets');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );
}

export function subscribeMySupportTickets(
  ticketIds: string[],
  signedInFirebaseUid: string | null,
  onTickets: (tickets: SupportTicket[]) => void
): () => void {
  const ticketsMap = new Map<string, SupportTicket>();
  const unsubs: (() => void)[] = [];

  const emitSorted = () => {
    const list = Array.from(ticketsMap.values());
    list.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    onTickets(list);
  };

  const validIds = Array.from(
    new Set(ticketIds.filter((id) => isValidSupportTicketId(id)))
  ).slice(0, 20);

  if (signedInFirebaseUid) {
    const q = query(
      collection(db, 'support_tickets'),
      where('userId', '==', signedInFirebaseUid),
      limit(30)
    );
    const unsubUid = onSnapshot(
      q,
      (snap) => {
        snap.docs.forEach((d) => {
          ticketsMap.set(d.id, mapTicketDoc(d.id, d.data()));
        });
        emitSorted();
      },
      () => {
        // Ignore transient read issues for customer list
      }
    );
    unsubs.push(unsubUid);
  }

  validIds.forEach((ticketId) => {
    const unsubDoc = onSnapshot(
      doc(db, 'support_tickets', ticketId),
      (snap) => {
        if (snap.exists()) {
          ticketsMap.set(ticketId, mapTicketDoc(snap.id, snap.data()));
        } else {
          ticketsMap.delete(ticketId);
        }
        emitSorted();
      },
      () => {
        // Ignore deleted/offline single ticket reads
      }
    );
    unsubs.push(unsubDoc);
  });

  if (validIds.length === 0 && !signedInFirebaseUid) {
    emitSorted();
  }

  return () => {
    unsubs.forEach((fn) => fn());
  };
}

export function subscribeSupportMessages(
  ticketId: string,
  onMessages: (messages: SupportMessage[]) => void,
  onSyncError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'support_tickets', ticketId, 'messages'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapMessageDoc(d.id, ticketId, d.data())
      );
      list.sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
      onMessages(list);
    },
    (error) => {
      if (onSyncError) {
        try {
          handleFirestoreError(
            error,
            OperationType.LIST,
            `support_tickets/${ticketId}/messages`
          );
        } catch (e) {
          onSyncError(e as Error);
        }
      }
    }
  );
}
