import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Clock,
  Image as ImageIcon,
  Loader2,
  Lock,
  Megaphone,
  Power,
  RefreshCw,
  Send,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { DEFAULT_PUBLIC_SITE_URL } from '../services/walletStore';

interface TgSubscriber {
  chatId: string;
  firstName: string;
  username: string;
  joinedAt: string;
  lastSentAt: string | null;
  sendCount: number;
}

interface TgBotStatus {
  hasToken: boolean;
  tokenPreview: string;
  tokenSource: 'none' | 'env' | 'panel';
  persisted?: boolean;
  botUsername: string;
  botFirstName: string;
  ownerAdminLinked?: boolean;
  ownerChatIdPreview?: string;
  deliveryMode?: 'webhook' | 'polling';
  supportHandle?: string;
  supportUrl?: string;
  running: boolean;
  subscriberCount: number;
  subscribers: TgSubscriber[];
  totalSent: number;
  lastPollAt: string | null;
  lastBroadcastAt: string | null;
  lastError: string;
  config: {
    enabled: boolean;
    targetUrl: string;
    buttonText: string;
    welcomeMessage: string;
    hourlyMessage: string;
    intervalMinutes: number;
  };
}

interface TgStoreSummary {
  storeName: string;
  supportHandle: string;
  supportUrl: string;
  catalogSource: string;
  productCount: number;
  products: Array<{
    id: string;
    title: string;
    format: string;
    isFree: boolean;
    pricePkr: number;
    priceUsdt: number;
  }>;
}

interface TelegramOwnerAdminViewProps {
  onOpenStore: () => void;
  onOpenGoogleAdmin: () => void;
}

const INTERVAL_PRESETS = [
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '3h', minutes: 180 },
  { label: '6h', minutes: 360 },
  { label: '12h', minutes: 720 },
  { label: '24h', minutes: 1440 },
];

type AdminTab = 'settings' | 'post' | 'users';

function readTelegramInitData(): string {
  try {
    const win = window as unknown as {
      Telegram?: { WebApp?: { initData?: string; ready?: () => void; expand?: () => void } };
    };
    const fromSdk = win.Telegram?.WebApp?.initData;
    if (fromSdk && fromSdk.trim().length > 0) {
      win.Telegram?.WebApp?.ready?.();
      win.Telegram?.WebApp?.expand?.();
      return fromSdk.trim();
    }
    const rawHash = window.location.hash || '';
    const cleaned = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
    if (cleaned.includes('tgWebAppData=')) {
      const params = new URLSearchParams(cleaned);
      const val = params.get('tgWebAppData');
      if (val && val.trim().length > 0) return val.trim();
    }
    const sp = new URLSearchParams(window.location.search || '');
    const fromSearch = sp.get('tgWebAppData');
    if (fromSearch && fromSearch.trim().length > 0) return fromSearch.trim();
  } catch {
    // ignore read error
  }
  return '';
}

export function TelegramOwnerAdminView({
  onOpenStore,
  onOpenGoogleAdmin,
}: TelegramOwnerAdminViewProps) {
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerUsername, setOwnerUsername] = useState('');

  const [status, setStatus] = useState<TgBotStatus | null>(null);
  const [store, setStore] = useState<TgStoreSummary | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('settings');

  // Form states
  const [enabled, setEnabled] = useState(true);
  const [targetUrl, setTargetUrl] = useState(DEFAULT_PUBLIC_SITE_URL);
  const [buttonText, setButtonText] = useState('Open Expert Store');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [hourlyMessage, setHourlyMessage] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState(60);

  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [broadcastingLink, setBroadcastingLink] = useState(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // New Post states
  const [postMessage, setPostMessage] = useState('');
  const [postImageUrl, setPostImageUrl] = useState('');
  const [postButtonText, setPostButtonText] = useState('');
  const [postButtonUrl, setPostButtonUrl] = useState('');
  const [sendingPost, setSendingPost] = useState(false);

  const applyStatus = useCallback((next: TgBotStatus, nextStore?: TgStoreSummary | null) => {
    setStatus(next);
    if (nextStore !== undefined) setStore(nextStore);
    setEnabled(next.config.enabled);
    setTargetUrl(next.config.targetUrl || DEFAULT_PUBLIC_SITE_URL);
    setButtonText(next.config.buttonText || 'Open Expert Store');
    setWelcomeMessage(next.config.welcomeMessage);
    setHourlyMessage(next.config.hourlyMessage);
    setIntervalMinutes(next.config.intervalMinutes || 60);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const authenticate = async () => {
      setAuthLoading(true);
      setAuthError('');
      const initData = readTelegramInitData();
      if (!initData) {
        if (!cancelled) {
          setAuthError(
            'Please open this Admin Panel directly from the button inside your paired Telegram bot.'
          );
          setAuthLoading(false);
        }
        return;
      }
      try {
        const resp = await fetch('/api/telegram-bot/webapp-auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ initData }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          token?: string;
          ownerName?: string;
          ownerUsername?: string;
          status?: TgBotStatus;
          store?: TgStoreSummary | null;
          error?: string;
        };
        if (!resp.ok || !data.token || !data.status) {
          throw new Error(data.error || 'Owner verification failed.');
        }
        if (cancelled) return;
        setSessionToken(data.token);
        setOwnerName(data.ownerName || 'Owner');
        setOwnerUsername(data.ownerUsername || '');
        applyStatus(data.status, data.store ?? null);
      } catch (err) {
        if (!cancelled) {
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Could not verify your Telegram owner account.'
          );
        }
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    };
    void authenticate();
    return () => {
      cancelled = true;
    };
  }, [applyStatus]);

  const handleRefresh = async () => {
    if (!sessionToken) return;
    setRefreshing(true);
    setBanner(null);
    try {
      const resp = await fetch('/api/telegram-bot/status', {
        method: 'GET',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const data = (await resp.json().catch(() => ({}))) as TgBotStatus & {
        store?: TgStoreSummary | null;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not refresh status.');
      }
      applyStatus(data, data.store ?? null);
      setBanner({ ok: true, text: 'Status refreshed.' });
    } catch (err) {
      setBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Refresh failed.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!sessionToken) return;
    setSaving(true);
    setBanner(null);
    try {
      const resp = await fetch('/api/telegram-bot/config', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          enabled,
          targetUrl: targetUrl.trim(),
          buttonText: buttonText.trim(),
          welcomeMessage: welcomeMessage.trim(),
          hourlyMessage: hourlyMessage.trim(),
          intervalMinutes: Math.max(1, Math.min(1440, Number(intervalMinutes) || 60)),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as TgBotStatus & {
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not save settings.');
      }
      applyStatus(data);
      setBanner({
        ok: true,
        text: data.running ? 'Settings saved — bot is LIVE!' : 'Settings saved (paused).',
      });
    } catch (err) {
      setBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSendStoreLinkNow = async () => {
    if (!sessionToken) return;
    setBroadcastingLink(true);
    setBanner(null);
    try {
      const resp = await fetch('/api/telegram-bot/broadcast', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const data = (await resp.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        status?: TgBotStatus;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Broadcast failed.');
      }
      if (data.status) applyStatus(data.status);
      setBanner({
        ok: (data.sent ?? 0) > 0,
        text:
          (data.sent ?? 0) > 0
            ? `Store link sent to ${data.sent} subscriber${data.sent === 1 ? '' : 's'}!`
            : 'No active subscribers yet.',
      });
    } catch (err) {
      setBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Broadcast failed.',
      });
    } finally {
      setBroadcastingLink(false);
    }
  };

  const handleSendNewPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!sessionToken) return;
    setBanner(null);
    const trimmedMsg = postMessage.trim();
    const trimmedImg = postImageUrl.trim();
    const trimmedBtnText = postButtonText.trim();
    const trimmedBtnUrl = postButtonUrl.trim();

    if (!trimmedMsg && !trimmedImg) {
      setBanner({ ok: false, text: 'Write a post message or add an image link first.' });
      return;
    }
    if ((trimmedBtnText && !trimmedBtnUrl) || (!trimmedBtnText && trimmedBtnUrl)) {
      setBanner({
        ok: false,
        text: 'To add a button, enter both Button Text and Button Link.',
      });
      return;
    }

    setSendingPost(true);
    try {
      const resp = await fetch('/api/telegram-bot/post', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: trimmedMsg,
          imageUrl: trimmedImg || undefined,
          buttonText: trimmedBtnText || undefined,
          buttonUrl: trimmedBtnUrl || undefined,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        totalSubscribers?: number;
        status?: TgBotStatus;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not send post.');
      }
      if (data.status) applyStatus(data.status);
      const sent = data.sent ?? 0;
      const failed = data.failed ?? 0;
      const total = data.totalSubscribers ?? 0;
      if (total === 0) {
        setBanner({ ok: false, text: 'No active subscribers yet.' });
      } else {
        setBanner({
          ok: sent > 0,
          text: `Post sent to ${sent} of ${total} user${total === 1 ? '' : 's'}${
            failed > 0 ? ` (${failed} failed)` : ''
          }.`,
        });
        if (sent > 0) {
          setPostMessage('');
          setPostImageUrl('');
          setPostButtonText('');
          setPostButtonUrl('');
        }
      }
    } catch (err) {
      setBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Post failed.',
      });
    } finally {
      setSendingPost(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F6F7FB] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center space-y-3 max-w-xs w-full">
          <Loader2 className="w-7 h-7 animate-spin text-violet-700 mx-auto" />
          <p className="font-display font-bold text-sm text-slate-900">
            Verifying Owner Access...
          </p>
          <p className="text-xs text-slate-500">
            Opening your Telegram Admin Panel directly — no Gmail login required.
          </p>
        </div>
      </div>
    );
  }

  if (authError || !sessionToken || !status) {
    return (
      <div className="min-h-screen bg-[#F6F7FB] flex items-center justify-center p-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs max-w-sm w-full space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-cyan-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display font-extrabold text-lg text-slate-900">
              Owner Verification Required
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">{authError}</p>
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onOpenStore}
              className="min-h-[44px] w-full rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
            >
              Open Expert Store
            </button>
            <button
              type="button"
              onClick={onOpenGoogleAdmin}
              className="min-h-[42px] w-full rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              Web Admin (Google Sign-In)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7FB] text-slate-900 pb-10">
      {/* Compact Owner Header */}
      <header className="bg-slate-950 text-white px-4 py-4 border-b border-cyan-500/20 sticky top-0 z-20">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-sm sm:text-base truncate">
                Expert Store — Owner Panel
              </h1>
              <p className="text-[11px] text-cyan-200/80 font-mono truncate">
                {ownerName}
                {ownerUsername ? ` (@${ownerUsername})` : ''} · Verified via Telegram
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            aria-label="Refresh status"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div
            className={`rounded-2xl border p-3.5 shadow-xs ${
              status.running
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Status</span>
              <Power
                className={`w-3.5 h-3.5 ${
                  status.running ? 'text-emerald-600' : 'text-slate-400'
                }`}
              />
            </div>
            <p
              className={`mt-1 font-display font-extrabold text-lg ${
                status.running ? 'text-emerald-700' : 'text-slate-800'
              }`}
            >
              {status.running ? 'LIVE' : 'Paused'}
            </p>
            <p className="text-[10px] font-mono text-slate-500">
              {status.deliveryMode === 'webhook' ? '24/7 Webhook' : 'Live Polling'}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Subscribers</span>
              <Users className="w-3.5 h-3.5 text-cyan-600" />
            </div>
            <p className="mt-1 font-display font-extrabold text-xl text-slate-900 tabular-nums">
              {status.subscriberCount}
            </p>
            <p className="text-[10px] text-slate-500">Active users</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Total Sent</span>
              <Send className="w-3.5 h-3.5 text-violet-600" />
            </div>
            <p className="mt-1 font-display font-extrabold text-xl text-violet-700 tabular-nums">
              {status.totalSent}
            </p>
            <p className="text-[10px] text-slate-500">Messages</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Repeat</span>
              <Clock className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <p className="mt-1 font-display font-extrabold text-xl text-amber-700 tabular-nums">
              {status.config.intervalMinutes}m
            </p>
            <p className="text-[10px] text-slate-500">Auto interval</p>
          </div>
        </div>

        {banner && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
              banner.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'settings'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('post')}
            className={`min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'post'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>New Post</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'users'
                ? 'bg-violet-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Users ({status.subscriberCount})</span>
          </button>
        </div>

        {/* Settings Tab */}
        {activeTab === 'settings' && (
          <form
            onSubmit={handleSaveSettings}
            className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-sm text-slate-900">
                  Bot Auto-Sender Settings
                </h2>
                <p className="text-[11px] font-mono text-slate-500">
                  @{status.botUsername || 'connected'}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Active</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Store Link Sent to Users
              </label>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Button Text
              </label>
              <input
                type="text"
                required
                maxLength={48}
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Welcome Message (On /start)
              </label>
              <textarea
                rows={3}
                required
                maxLength={2500}
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Auto Repeat Message
              </label>
              <textarea
                rows={3}
                required
                maxLength={2500}
                value={hourlyMessage}
                onChange={(e) => setHourlyMessage(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs sm:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Repeat Interval (Minutes)
              </label>
              <div className="flex flex-wrap gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={intervalMinutes}
                  onChange={(e) =>
                    setIntervalMinutes(
                      Math.max(1, Math.min(1440, Number(e.target.value) || 60))
                    )
                  }
                  className="w-20 min-h-[38px] px-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-mono font-bold"
                />
                {INTERVAL_PRESETS.map((p) => (
                  <button
                    key={p.minutes}
                    type="button"
                    onClick={() => setIntervalMinutes(p.minutes)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border ${
                      intervalMinutes === p.minutes
                        ? 'bg-cyan-600 border-cyan-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] flex-1 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{saving ? 'Saving...' : 'Save Settings'}</span>
              </button>
              <button
                type="button"
                disabled={broadcastingLink}
                onClick={() => void handleSendStoreLinkNow()}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                {broadcastingLink ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Send Link</span>
              </button>
            </div>
          </form>
        )}

        {/* New Post Broadcast Tab */}
        {activeTab === 'post' && (
          <form
            onSubmit={handleSendNewPost}
            className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3.5"
          >
            <div>
              <h2 className="font-display font-bold text-sm text-slate-900">
                New Post / Broadcast to All Users
              </h2>
              <p className="text-xs text-slate-500">
                Sends immediately to all <strong>{status.subscriberCount}</strong> bot subscribers.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Post Message (Urdu / English / Emoji)
              </label>
              <textarea
                rows={4}
                maxLength={3800}
                value={postMessage}
                onChange={(e) => setPostMessage(e.target.value)}
                placeholder="Write your announcement, offer, or update..."
                className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 focus:outline-none text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-700 mb-1 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                <span>Optional Image URL (https://...)</span>
              </label>
              <input
                type="url"
                value={postImageUrl}
                onChange={(e) => setPostImageUrl(e.target.value)}
                placeholder="https://example.com/photo.jpg"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 focus:outline-none text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Optional Button Text
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={postButtonText}
                  onChange={(e) => setPostButtonText(e.target.value)}
                  placeholder="e.g. Open Offer"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Optional Button Link
                </label>
                <input
                  type="url"
                  value={postButtonUrl}
                  onChange={(e) => setPostButtonUrl(e.target.value)}
                  placeholder={targetUrl || DEFAULT_PUBLIC_SITE_URL}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={sendingPost}
              className="min-h-[46px] w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              {sendingPost ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Megaphone className="w-4 h-4" />
              )}
              <span>
                {sendingPost
                  ? 'Sending Post...'
                  : `Send Post to All Users (${status.subscriberCount})`}
              </span>
            </button>
          </form>
        )}

        {/* Users & Store Snapshot Tab */}
        {activeTab === 'users' && (
          <div className="space-y-3.5">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
              <h2 className="font-display font-bold text-sm text-slate-900">
                Bot Subscribers ({status.subscriberCount})
              </h2>
              {status.subscribers.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-xl">
                  No subscribers yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {status.subscribers.map((s) => (
                    <div
                      key={s.chatId}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {s.firstName}{' '}
                          {s.username && (
                            <span className="font-mono text-[11px] text-cyan-700">
                              @{s.username}
                            </span>
                          )}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400">
                          Joined {new Date(s.joinedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-emerald-700 shrink-0">
                        {s.sendCount} sent
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {store && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Store className="w-4 h-4 text-violet-700" />
                    <h3 className="font-display font-bold text-sm text-slate-900">
                      {store.storeName} ({store.productCount} products)
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">
                    {store.supportHandle}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {store.products.map((p) => (
                    <div
                      key={p.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-slate-800 truncate">
                        {p.title}
                      </span>
                      <span className="font-mono text-[11px] text-slate-600 shrink-0">
                        {p.isFree ? 'FREE' : `₹${p.pricePkr}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Links */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-slate-500">
          <button
            type="button"
            onClick={onOpenStore}
            className="font-semibold text-slate-700 hover:text-slate-900 underline underline-offset-2"
          >
            View Storefront
          </button>
          <button
            type="button"
            onClick={onOpenGoogleAdmin}
            className="font-semibold text-violet-700 hover:text-violet-900 underline underline-offset-2"
          >
            Edit Products / Orders (Google Login)
          </button>
        </div>
      </main>
    </div>
  );
}
