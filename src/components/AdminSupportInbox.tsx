import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Headphones,
  MessageCircle,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { SupportMessage, SupportTicket } from '../types/store';
import {
  deleteSupportTicket,
  markTicketReadByAdmin,
  sendSupportMessage,
  subscribeSupportMessages,
  updateSupportTicketStatus,
} from '../services/supportStore';

interface AdminSupportInboxProps {
  tickets: SupportTicket[];
  onNotify: (msg: string) => void;
}

type StatusFilter = 'all' | 'open' | 'replied' | 'closed';

const QUICK_REPLIES = [
  'Payment received! Verifying your order now.',
  'Order approved — open My Orders to get your direct link.',
  'Please send your Transaction ID (TID) or screenshot details.',
  'Thank you for contacting Expert Store! How can we help?',
];

function formatDateTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function AdminSupportInbox({
  tickets,
  onNotify,
}: AdminSupportInboxProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const markedReadKeyRef = useRef<string | null>(null);

  const unreadCount = tickets.filter((t) => t.unreadByAdmin).length;
  const openCount = tickets.filter((t) => t.status === 'open').length;
  const selectedTicket = tickets.find((t) => t.id === selectedId) || null;

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (filter !== 'all' && t.status !== filter) return false;
      if (!q) return true;
      return (
        t.customerName.toLowerCase().includes(q) ||
        (t.customerContact || '').toLowerCase().includes(q) ||
        (t.customerEmail || '').toLowerCase().includes(q) ||
        (t.customerUsername || '').toLowerCase().includes(q) ||
        (t.orderId || '').toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.lastMessagePreview.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
      );
    });
  }, [tickets, filter, search]);

  // Dedicated live message subscription — depends ONLY on selectedId
  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeSupportMessages(
      selectedId,
      (list) => {
        setMessages(list);
      },
      () => {
        onNotify('Could not load conversation messages. Check connection.');
      }
    );
    return unsub;
  }, [selectedId, onNotify]);

  // Separate non-looping read marker for admin
  useEffect(() => {
    if (!selectedTicket || !selectedTicket.unreadByAdmin) return;
    const key = `${selectedTicket.id}:${selectedTicket.updatedAt}`;
    if (markedReadKeyRef.current === key) return;
    markedReadKeyRef.current = key;
    void markTicketReadByAdmin(selectedTicket.id);
  }, [selectedTicket]);

  useEffect(() => {
    if (selectedId && messages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [selectedId, messages.length]);

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    const clean = replyText.trim();
    if (!clean) return;
    setSending(true);
    try {
      await sendSupportMessage(
        selectedTicket.id,
        'admin',
        'Expert Store Admin',
        clean
      );
      setReplyText('');
      onNotify('Reply sent to customer!');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not send reply.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleToggleClosed = async (ticket: SupportTicket) => {
    const nextStatus = ticket.status === 'closed' ? 'open' : 'closed';
    try {
      await updateSupportTicketStatus(ticket.id, nextStatus);
      onNotify(
        nextStatus === 'closed' ? 'Ticket marked closed' : 'Ticket reopened'
      );
    } catch {
      onNotify('Could not update ticket status.');
    }
  };

  const handleDelete = async (ticketId: string) => {
    try {
      await deleteSupportTicket(ticketId);
      setConfirmDeleteId(null);
      if (selectedId === ticketId) setSelectedId(null);
      onNotify('Conversation deleted');
    } catch {
      onNotify('Could not delete conversation.');
    }
  };

  const handleCopy = (val: string, label: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(val).catch(() => undefined);
    }
    onNotify(`${label} copied`);
  };

  return (
    <div className="space-y-4">
      {/* Summary Header */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Total Chats</p>
          <p className="mt-1 font-display font-extrabold text-xl text-slate-900 tabular-nums">
            {tickets.length}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200/80 p-3.5">
          <p className="text-[11px] font-medium text-amber-700">Needs Reply</p>
          <p className="mt-1 font-display font-extrabold text-xl text-amber-800 tabular-nums">
            {openCount}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-violet-200/80 p-3.5">
          <p className="text-[11px] font-medium text-violet-700">Unread New</p>
          <p className="mt-1 font-display font-extrabold text-xl text-violet-800 tabular-nums">
            {unreadCount}
          </p>
        </div>
      </div>

      {/* Filter & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'open', label: 'Needs Reply' },
              { id: 'replied', label: 'Replied' },
              { id: 'closed', label: 'Closed' },
            ] as { id: StatusFilter; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filter === f.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, order, message..."
            className="w-full min-h-[38px] pl-9 pr-8 rounded-xl border border-slate-200 bg-white focus:border-violet-600 focus:outline-none text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Split Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Conversation List */}
        <div
          className={`lg:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden ${
            selectedTicket ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
            <Headphones className="w-4 h-4 text-violet-700" />
            <h3 className="font-display font-bold text-sm text-slate-900">
              Customer Messages ({filteredTickets.length})
            </h3>
          </div>

          {filteredTickets.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <MessageCircle className="w-5 h-5" />
              </div>
              <p className="font-semibold text-sm text-slate-700">
                No support messages yet
              </p>
              <p className="text-xs text-slate-500">
                When customers tap Customer Support on the store, their messages appear here live.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {filteredTickets.map((t) => {
                const isSelected = t.id === selectedId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left p-3.5 transition-colors ${
                      isSelected
                        ? 'bg-violet-50/90'
                        : t.unreadByAdmin
                        ? 'bg-amber-50/50 hover:bg-amber-50/80'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        {t.unreadByAdmin && (
                          <span className="w-2.5 h-2.5 rounded-full bg-violet-600 shrink-0" />
                        )}
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {t.customerName}
                        </p>
                        {t.customerUsername && (
                          <span className="text-[11px] font-mono text-violet-700 shrink-0">
                            @{t.customerUsername}
                          </span>
                        )}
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
                        {t.status}
                      </span>
                    </div>

                    <p className="mt-0.5 text-xs font-medium text-slate-700 truncate">
                      {t.subject}
                      {t.orderId ? (
                        <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                          · {t.orderId}
                        </span>
                      ) : null}
                    </p>

                    <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                      {t.lastSender === 'admin' ? 'You: ' : ''}
                      {t.lastMessagePreview}
                    </p>

                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="truncate max-w-[180px]">
                        {t.customerContact || t.customerEmail || t.id}
                      </span>
                      <span className="shrink-0">
                        {formatDateTimeShort(t.updatedAt)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Thread View */}
        <div
          className={`lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col min-h-[460px] ${
            selectedTicket ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedTicket ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center">
                <MessageCircle className="w-6 h-6" />
              </div>
              <p className="font-display font-semibold text-slate-800">
                Select a conversation
              </p>
              <p className="text-xs text-slate-500 max-w-xs">
                Click any customer message on the left to read details and reply live.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      className="lg:hidden w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0"
                      aria-label="Back to list"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <h4 className="font-display font-bold text-sm text-slate-900 truncate">
                        {selectedTicket.customerName}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          — {selectedTicket.subject}
                        </span>
                      </h4>
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        {selectedTicket.id}
                        {selectedTicket.orderId
                          ? ` · Order ${selectedTicket.orderId}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleClosed(selectedTicket)}
                      className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                    >
                      {selectedTicket.status === 'closed' ? 'Reopen' : 'Close'}
                    </button>
                    {confirmDeleteId === selectedTicket.id ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(selectedTicket.id)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedTicket.id)}
                        aria-label="Delete conversation"
                        className="w-8 h-8 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Contact Meta Strip */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                  {selectedTicket.customerContact && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(selectedTicket.customerContact!, 'Contact')
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100"
                    >
                      <Copy className="w-3 h-3 text-slate-400" />
                      <span>{selectedTicket.customerContact}</span>
                    </button>
                  )}
                  {selectedTicket.customerEmail && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(selectedTicket.customerEmail!, 'Email')
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100"
                    >
                      <Copy className="w-3 h-3 text-slate-400" />
                      <span>{selectedTicket.customerEmail}</span>
                    </button>
                  )}
                  {selectedTicket.customerUsername && (
                    <span className="px-2 py-1 rounded-lg bg-violet-50 text-violet-800 font-mono">
                      @{selectedTicket.customerUsername}
                    </span>
                  )}
                  <span className="ml-auto inline-flex items-center gap-1 font-medium">
                    {selectedTicket.status === 'replied' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Replied
                      </>
                    ) : selectedTicket.status === 'closed' ? (
                      'Closed'
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        Awaiting reply
                      </>
                    )}
                  </span>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[340px] bg-[#F6F7FB]">
                {messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-8">
                    Loading messages...
                  </p>
                ) : (
                  messages.map((m) => {
                    const isAdmin = m.sender === 'admin';
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          isAdmin ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words shadow-xs ${
                            isAdmin
                              ? 'bg-gradient-to-br from-violet-700 to-indigo-700 text-white rounded-br-md'
                              : 'bg-white border border-slate-200 text-slate-900 rounded-bl-md'
                          }`}
                        >
                          <span
                            className={`block text-[10px] font-bold uppercase tracking-wide mb-0.5 ${
                              isAdmin ? 'text-violet-200' : 'text-slate-400'
                            }`}
                          >
                            {isAdmin ? 'You (Admin)' : selectedTicket.customerName}
                          </span>
                          {m.text}
                        </div>
                        <span className="text-[10px] text-slate-400 mt-1 px-1">
                          {formatDateTimeShort(m.createdAt)}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Quick Replies */}
              <div className="px-3 pt-2.5 pb-1 border-t border-slate-100 bg-white flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => setReplyText(qr)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-violet-50 hover:text-violet-800 text-[11px] font-medium text-slate-600 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {qr}
                  </button>
                ))}
              </div>

              {/* Reply Input */}
              <form
                onSubmit={handleSendReply}
                className="p-3 bg-white flex items-end gap-2 shrink-0"
              >
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendReply(e);
                    }
                  }}
                  placeholder="Write a reply to customer..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 focus:border-violet-600 focus:outline-none text-sm resize-none"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
