import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Headphones,
  MessageCircle,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  Order,
  StoreSettings,
  SupportMessage,
  SupportTicket,
  UserProfile,
} from '../types/store';
import {
  markTicketReadByCustomer,
  sendSupportMessage,
  subscribeSupportMessages,
} from '../services/supportStore';

interface SupportModalProps {
  open: boolean;
  storeSettings: StoreSettings;
  user: UserProfile | null;
  orders: Order[];
  tickets: SupportTicket[];
  initialOrderId?: string | null;
  onClose: () => void;
  onCreateTicket: (payload: {
    customerName: string;
    customerContact: string;
    orderId: string;
    subject: string;
    message: string;
  }) => Promise<SupportTicket>;
  onNotify: (msg: string) => void;
}

const TOPICS = [
  'Order / Payment',
  'Download Link',
  'Product Question',
  'Other',
];

function formatTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatDateCompact(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

function getTelegramUrl(raw: string): string {
  const clean = (raw || '').trim();
  if (!clean) return 'https://t.me/WinGoProAdmin';
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://t.me/${clean.replace(/^@/, '')}`;
}

export function SupportModal({
  open,
  storeSettings,
  user,
  orders,
  tickets,
  initialOrderId,
  onClose,
  onCreateTicket,
  onNotify,
}: SupportModalProps) {
  const [tab, setTab] = useState<'new' | 'chats'>('new');
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);

  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerContact, setCustomerContact] = useState(user?.contact || '');
  const [subject, setSubject] = useState(TOPICS[0]);
  const [orderId, setOrderId] = useState(initialOrderId || '');
  const [messageText, setMessageText] = useState('');
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [loadingChat, setLoadingChat] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);
  const markedReadKeyRef = useRef<string | null>(null);

  const unreadCount = tickets.filter((t) => t.unreadByCustomer).length;
  const activeTicket =
    tickets.find((t) => t.id === activeTicketId) || null;

  // Initialize fields & smartly pick tab only when modal transitions closed -> open
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      markedReadKeyRef.current = null;
      return;
    }
    if (user?.name) setCustomerName((prev) => prev || user.name);
    if (user?.contact) setCustomerContact((prev) => prev || user.contact);

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      if (initialOrderId) {
        setOrderId(initialOrderId);
        setSubject('Order / Payment');
        setTab('new');
        setActiveTicketId(null);
      } else {
        const unreadTicket = tickets.find((t) => t.unreadByCustomer);
        if (unreadTicket) {
          setTab('chats');
          setActiveTicketId(unreadTicket.id);
        } else if (tickets.length === 1) {
          setTab('chats');
          setActiveTicketId(tickets[0].id);
        }
      }
    }
  }, [open, user, initialOrderId, tickets]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Dedicated live messages listener — NEVER depends on tickets array so replies stream without teardown
  useEffect(() => {
    if (!open || !activeTicketId) {
      setMessages([]);
      setChatError(null);
      setLoadingChat(false);
      return;
    }
    setLoadingChat(true);
    setChatError(null);
    const unsub = subscribeSupportMessages(
      activeTicketId,
      (list) => {
        setMessages(list);
        setLoadingChat(false);
        setChatError(null);
      },
      () => {
        setLoadingChat(false);
        setChatError('Could not load replies right now. Please check your connection.');
      }
    );
    return unsub;
  }, [open, activeTicketId]);

  // Separate non-looping read marker when customer sees an unread admin reply
  useEffect(() => {
    if (!open || !activeTicket || !activeTicket.unreadByCustomer) return;
    const key = `${activeTicket.id}:${activeTicket.updatedAt}`;
    if (markedReadKeyRef.current === key) return;
    markedReadKeyRef.current = key;
    void markTicketReadByCustomer(activeTicket.id);
  }, [open, activeTicket]);

  useEffect(() => {
    if (activeTicketId && messages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTicketId, messages.length]);

  if (!open) return null;

  const supportHandle =
    storeSettings.supportTelegramSupport ||
    storeSettings.supportTelegram ||
    '@WinGoProAdmin';

  const handleSubmitNew = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = customerName.trim() || user?.name || 'Guest Customer';
    const cleanMsg = messageText.trim();
    if (!cleanMsg) {
      onNotify('Please write your message first.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await onCreateTicket({
        customerName: cleanName,
        customerContact: customerContact.trim(),
        orderId: orderId.trim(),
        subject: subject.trim() || 'General Help',
        message: cleanMsg,
      });
      setMessageText('');
      setActiveTicketId(created.id);
      setTab('chats');
      onNotify('Message sent! Admin will reply here shortly.');
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Could not send message. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTicket) return;
    const clean = replyText.trim();
    if (!clean) return;
    setSendingReply(true);
    try {
      await sendSupportMessage(
        activeTicket.id,
        'customer',
        activeTicket.customerName || user?.name || 'Customer',
        clean
      );
      setReplyText('');
    } catch {
      onNotify('Could not send reply. Please check connection.');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Customer Support"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative z-10 w-full sm:max-w-md max-h-[90vh] sm:max-h-[82vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden motion-safe:animate-[viewEnter_180ms_cubic-bezier(0.16,1,0.3,1)]">
        {/* Header */}
        <div className="px-4 py-3.5 bg-gradient-to-r from-[#0E0A24] via-[#1D1347] to-[#271659] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeTicket && tab === 'chats' ? (
              <button
                type="button"
                onClick={() => setActiveTicketId(null)}
                aria-label="Back to messages"
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/35 flex items-center justify-center shrink-0">
                <Headphones className="w-4 h-4 text-amber-300" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base leading-tight truncate">
                {activeTicket && tab === 'chats'
                  ? activeTicket.subject
                  : 'Customer Support'}
              </h2>
              <p className="text-[11px] text-slate-300 truncate mt-0.5">
                {activeTicket && tab === 'chats'
                  ? `Ticket ${activeTicket.id}`
                  : 'Message Admin directly — replies appear here'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close support"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar (when not inside a thread) */}
        {!(activeTicket && tab === 'chats') && (
          <div className="px-4 pt-3 pb-2 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTab('new')}
              className={`flex-1 min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                tab === 'new'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Send Message
            </button>
            <button
              type="button"
              onClick={() => setTab('chats')}
              className={`flex-1 min-h-[38px] rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                tab === 'chats'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>My Messages ({tickets.length})</span>
              {unreadCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {tab === 'new' && (
            <form onSubmit={handleSubmitNew} className="p-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Ali Raza"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 focus:border-violet-600 focus:outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Telegram / WhatsApp
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={customerContact}
                    onChange={(e) => setCustomerContact(e.target.value)}
                    placeholder="@username or phone"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 focus:border-violet-600 focus:outline-none text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                  Topic
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {TOPICS.map((t) => {
                    const active = subject === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setSubject(t)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-violet-700 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              {orders.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Related Order (optional)
                  </label>
                  <select
                    value={orderId}
                    onChange={(e) => setOrderId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
                  >
                    <option value="">No specific order</option>
                    {orders.slice(0, 15).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.id} — {o.status}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Message *
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={1500}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Write your question, payment TID, or issue here..."
                  className="w-full p-3 rounded-xl border border-slate-200 focus:border-violet-600 focus:outline-none text-sm resize-none"
                />
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Replies appear inside My Messages</span>
                  <span className="font-mono tabular-nums">
                    {messageText.length}/1500
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Sending...' : 'Send Message to Admin'}</span>
              </button>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Private & direct support
                </span>
                <a
                  href={getTelegramUrl(supportHandle)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-violet-700 hover:underline truncate"
                >
                  Telegram: {supportHandle}
                </a>
              </div>
            </form>
          )}

          {tab === 'chats' && !activeTicket && (
            <div className="p-3 space-y-2">
              {tickets.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <MessageCircle className="w-6 h-6" />
                  </div>
                  <p className="font-display font-semibold text-sm text-slate-800">
                    No messages yet
                  </p>
                  <p className="text-xs text-slate-500">
                    Send a message and Admin replies will show up right here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('new')}
                    className="mt-2 min-h-[40px] px-4 rounded-xl bg-violet-700 text-white text-xs font-semibold"
                  >
                    Start Conversation
                  </button>
                </div>
              ) : (
                tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTicketId(t.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-colors ${
                      t.unreadByCustomer
                        ? 'bg-emerald-50/70 border-emerald-200 hover:bg-emerald-50'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {t.unreadByCustomer && (
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          )}
                          <p className="font-semibold text-sm text-slate-900 truncate">
                            {t.subject}
                          </p>
                        </div>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {t.id}
                          {t.orderId ? ` · Order ${t.orderId}` : ''}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase shrink-0 ${
                          t.status === 'replied'
                            ? 'bg-emerald-100 text-emerald-800'
                            : t.status === 'closed'
                            ? 'bg-slate-100 text-slate-600'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {t.status === 'replied'
                          ? 'Replied'
                          : t.status === 'closed'
                          ? 'Closed'
                          : 'Waiting'}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-600 line-clamp-2">
                      {t.lastSender === 'admin' ? 'Admin: ' : 'You: '}
                      {t.lastMessagePreview}
                    </p>
                    <p className="mt-1.5 text-[10px] text-slate-400">
                      {formatDateCompact(t.updatedAt)} ·{' '}
                      {formatTimeShort(t.updatedAt)}
                    </p>
                  </button>
                ))
              )}
            </div>
          )}

          {tab === 'chats' && activeTicket && (
            <div className="flex flex-col h-full min-h-[340px]">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-medium text-slate-600">
                  {activeTicket.status === 'replied' ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Live · Admin replied
                    </>
                  ) : activeTicket.status === 'closed' ? (
                    'Closed by Admin'
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      Live · Waiting for Admin
                    </>
                  )}
                </span>
                {activeTicket.orderId && (
                  <span className="font-mono text-slate-500 truncate">
                    {activeTicket.orderId}
                  </span>
                )}
              </div>

              <div className="flex-1 p-4 space-y-2.5 overflow-y-auto bg-[#F6F7FB]">
                {chatError ? (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 text-center">
                    {chatError}
                  </div>
                ) : loadingChat && messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-8">
                    Loading conversation...
                  </p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-8">
                    No messages in this conversation yet.
                  </p>
                ) : (
                  messages.map((m) => {
                    const isCustomer = m.sender === 'customer';
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          isCustomer ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words shadow-xs ${
                            isCustomer
                              ? 'bg-violet-700 text-white rounded-br-md'
                              : 'bg-white border border-slate-200 text-slate-900 rounded-bl-md'
                          }`}
                        >
                          {!isCustomer && (
                            <span className="block text-[10px] font-bold uppercase tracking-wide text-violet-700 mb-0.5">
                              Expert Store Admin
                            </span>
                          )}
                          {m.text}
                        </div>
                        <span className="text-[10px] text-slate-400 mt-1 px-1">
                          {formatTimeShort(m.createdAt)}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {activeTicket.status === 'closed' ? (
                <div className="p-3.5 border-t border-slate-200 bg-slate-50 text-center space-y-2 shrink-0">
                  <p className="text-xs font-medium text-slate-600">
                    This chat was closed by Admin.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTicketId(null);
                      setTab('new');
                    }}
                    className="min-h-[38px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold"
                  >
                    Start New Message
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSendReply}
                  className="p-3 border-t border-slate-200 bg-white flex items-end gap-2 shrink-0"
                >
                  <textarea
                    rows={1}
                    maxLength={1500}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendReply(e);
                      }
                    }}
                    placeholder="Write a reply..."
                    className="flex-1 min-h-[42px] max-h-24 px-3 py-2.5 rounded-xl border border-slate-200 focus:border-violet-600 focus:outline-none text-sm resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    aria-label="Send reply"
                    className="w-11 h-11 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
