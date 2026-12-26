import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Power,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { auth } from '../firebase';
import { DEFAULT_PUBLIC_SITE_URL } from '../services/walletStore';

interface TelegramSubscriberView {
  chatId: string;
  firstName: string;
  username: string;
  joinedAt: string;
  lastSentAt: string | null;
  sendCount: number;
}

interface TelegramBotStatus {
  hasToken: boolean;
  tokenPreview: string;
  tokenSource: 'none' | 'env' | 'panel';
  botUsername: string;
  botFirstName: string;
  running: boolean;
  subscriberCount: number;
  subscribers: TelegramSubscriberView[];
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

interface AdminTelegramBotTabProps {
  defaultStoreUrl?: string;
  onNotify: (msg: string) => void;
}

const INTERVAL_PRESETS = [
  { label: '30m', minutes: 30 },
  { label: '1 hour', minutes: 60 },
  { label: '3 hours', minutes: 180 },
  { label: '6 hours', minutes: 360 },
  { label: '12 hours', minutes: 720 },
  { label: '24 hours', minutes: 1440 },
];

export function AdminTelegramBotTab({
  defaultStoreUrl,
  onNotify,
}: AdminTelegramBotTabProps) {
  const [status, setStatus] = useState<TelegramBotStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState('');

  const [tokenInput, setTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [targetUrl, setTargetUrl] = useState(
    defaultStoreUrl || DEFAULT_PUBLIC_SITE_URL
  );
  const [buttonText, setButtonText] = useState('Open Expert Store');
  const [welcomeMessage, setWelcomeMessage] = useState(
    'Welcome to Expert Store! Tap the button below to access our latest tools, APKs, PDFs, and VIP predictors.'
  );
  const [hourlyMessage, setHourlyMessage] = useState(
    'Expert Store Live Link! Tap below anytime to check our latest predictors, HTML files, and offers.'
  );
  const [intervalMinutes, setIntervalMinutes] = useState(60);

  const getAuthHeaders = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Owner Google Sign-In session is required to manage the Telegram Bot.');
    }
    const idToken = await currentUser.getIdToken();
    return {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    };
  }, []);

  const applyStatus = useCallback((next: TelegramBotStatus) => {
    setStatus(next);
    setEnabled(next.hasToken ? next.config.enabled : true);
    setTargetUrl(next.config.targetUrl || DEFAULT_PUBLIC_SITE_URL);
    setButtonText(next.config.buttonText || 'Open Expert Store');
    setWelcomeMessage(next.config.welcomeMessage);
    setHourlyMessage(next.config.hourlyMessage);
    setIntervalMinutes(next.config.intervalMinutes || 60);
  }, []);

  const fetchStatus = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/telegram-bot/status', {
          method: 'GET',
          headers,
        });
        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error(
            'Bot backend is only available on the live server URL (not static Blogger/Cloudflare Pages). Open Admin Panel on the live app server URL to start the bot.'
          );
        }
        const data = (await resp.json().catch(() => ({}))) as TelegramBotStatus & {
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(data.error || 'Could not load Telegram Bot status.');
        }
        applyStatus(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not reach the Telegram Bot server.'
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [applyStatus, getAuthHeaders]
  );

  useEffect(() => {
    void fetchStatus(false);
  }, [fetchStatus]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/telegram-bot/config', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          token: tokenInput.trim() || undefined,
          enabled,
          targetUrl: targetUrl.trim(),
          buttonText: buttonText.trim(),
          welcomeMessage: welcomeMessage.trim(),
          hourlyMessage: hourlyMessage.trim(),
          intervalMinutes: Math.max(1, Math.min(1440, Number(intervalMinutes) || 60)),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as TelegramBotStatus & {
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to save Telegram Bot settings.');
      }
      setTokenInput('');
      setShowToken(false);
      applyStatus(data);
      onNotify(
        data.running
          ? `Telegram Bot @${data.botUsername || 'connected'} is LIVE!`
          : 'Telegram Bot settings saved (paused).'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not save bot settings.';
      setError(msg);
      onNotify(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleBroadcastNow = async () => {
    setBroadcasting(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/telegram-bot/broadcast', {
        method: 'POST',
        headers,
      });
      const data = (await resp.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        status?: TelegramBotStatus;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Broadcast failed.');
      }
      if (data.status) applyStatus(data.status);
      onNotify(
        data.sent && data.sent > 0
          ? `Link sent to ${data.sent} subscriber${data.sent === 1 ? '' : 's'}!`
          : 'No active subscribers yet — ask users to tap /start on your bot first.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Broadcast failed.';
      setError(msg);
      onNotify(msg);
    } finally {
      setBroadcasting(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/telegram-bot/token', {
        method: 'DELETE',
        headers,
      });
      const data = (await resp.json().catch(() => ({}))) as TelegramBotStatus & {
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not disconnect token.');
      }
      applyStatus(data);
      setTokenInput('');
      onNotify('Telegram Bot disconnected and paused.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not disconnect bot.'
      );
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Status KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className={`rounded-2xl border p-4 shadow-xs ${
            status?.running
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Bot Status</span>
            <Power
              className={`w-4 h-4 ${
                status?.running ? 'text-emerald-600' : 'text-slate-400'
              }`}
            />
          </div>
          <p
            className={`mt-1 font-display font-extrabold text-xl ${
              status?.running ? 'text-emerald-700' : 'text-slate-800'
            }`}
          >
            {status?.running
              ? 'LIVE'
              : status?.hasToken
              ? 'Paused'
              : 'Not Set'}
          </p>
          <p className="text-[11px] font-mono text-slate-500 truncate">
            {status?.botUsername
              ? `@${status.botUsername}`
              : 'Connect token below'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Subscribers</span>
            <Users className="w-4 h-4 text-cyan-600" />
          </div>
          <p className="mt-1 font-display font-extrabold text-2xl text-slate-900 tabular-nums">
            {status?.subscriberCount ?? 0}
          </p>
          <p className="text-[11px] text-slate-500">Users who clicked /start</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Links Sent</span>
            <Send className="w-4 h-4 text-violet-600" />
          </div>
          <p className="mt-1 font-display font-extrabold text-2xl text-violet-700 tabular-nums">
            {status?.totalSent ?? 0}
          </p>
          <p className="text-[11px] text-slate-500">Welcome + Auto sends</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Auto Interval</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-1 font-display font-extrabold text-2xl text-amber-700 tabular-nums">
            {status?.config.intervalMinutes ?? intervalMinutes}m
          </p>
          <p className="text-[11px] text-slate-500">
            {(status?.config.intervalMinutes ?? intervalMinutes) === 60
              ? 'Every 1 hour'
              : 'Repeating send'}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-800 break-words">
          {error}
        </div>
      )}

      {status?.lastError && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
          <strong>Telegram notice:</strong> {status.lastError}
        </div>
      )}

      {/* Bot Config Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-950 text-cyan-300 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Telegram Bot Auto-Link Sender
              </h2>
              <p className="text-xs text-slate-500">
                User clicks <strong>/start</strong> → gets your store link instantly, then automatically again every hour.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 rounded"
            />
            <span>Bot Active</span>
          </label>
        </div>

        {/* Secure Token Input */}
        <div className="rounded-xl bg-slate-950 text-white border border-cyan-500/30 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Telegram Bot Token (from @BotFather)</span>
            </label>
            {status?.hasToken && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-[11px] font-mono text-emerald-200">
                <CheckCircle2 className="w-3 h-3" />
                <span>Connected: {status.tokenPreview}</span>
              </span>
            )}
          </div>

          <div className="relative flex gap-2">
            <div className="relative flex-1">
              <input
                type={showToken ? 'text' : 'password'}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder={
                  status?.hasToken
                    ? 'Leave blank to keep current token, or paste new token'
                    : 'Paste token e.g. 123456789:AAH...'
                }
                autoComplete="off"
                className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl border border-white/15 bg-white/10 text-xs sm:text-sm font-mono text-white placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowToken((p) => !p)}
                aria-label={showToken ? 'Hide token' : 'Show token'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-slate-300 hover:text-white"
              >
                {showToken ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-300 leading-relaxed">
            Your token stays strictly on the server (never shown to visitors or saved in public browser storage). For persistence across server restarts, you can also set <span className="font-mono text-cyan-200">TELEGRAM_BOT_TOKEN</span> in server secrets.
          </p>
        </div>

        {/* Store Link & Button */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Link Sent to Users (Blogger / Store URL)
            </label>
            <input
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder={DEFAULT_PUBLIC_SITE_URL}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs sm:text-sm font-mono"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Button Text
            </label>
            <input
              type="text"
              maxLength={48}
              value={buttonText}
              onChange={(e) => setButtonText(e.target.value)}
              placeholder="Open Expert Store"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
              required
            />
          </div>
        </div>

        {/* Messages */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Instant Welcome Message (On /start)
            </label>
            <textarea
              rows={3}
              maxLength={2500}
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs sm:text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Auto Repeat Message (Every Hour)
            </label>
            <textarea
              rows={3}
              maxLength={2500}
              value={hourlyMessage}
              onChange={(e) => setHourlyMessage(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs sm:text-sm"
              required
            />
          </div>
        </div>

        {/* Interval Selector */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700">
            Auto-Send Interval (Minutes)
          </label>
          <div className="flex flex-wrap items-center gap-2">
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
              className="w-28 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono font-bold tabular-nums"
              required
            />
            {INTERVAL_PRESETS.map((p) => (
              <button
                key={p.minutes}
                type="button"
                onClick={() => setIntervalMinutes(p.minutes)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                  intervalMinutes === p.minutes
                    ? 'bg-cyan-600 border-cyan-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Telegram Message & Button Bundle Preview */}
        <div className="rounded-xl bg-slate-100 border border-slate-200 p-3.5 space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 block">
            Live Preview (What Users Receive on /start)
          </span>
          <div className="max-w-sm rounded-2xl rounded-tl-sm bg-white border border-slate-200 p-3 shadow-xs space-y-2.5">
            <p className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
              {welcomeMessage.trim() || 'Welcome to Expert Store!'}
            </p>
            <div className="pt-0.5">
              <div className="w-full py-2 px-3 rounded-lg bg-slate-900 text-white text-center text-xs font-bold">
                🛍️ {buttonText.trim() || 'Open Expert Store'}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="submit"
            disabled={saving || loading}
            className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Bot className="w-4 h-4 text-cyan-300" />
            )}
            <span>{saving ? 'Connecting...' : 'Save & Start Bot'}</span>
          </button>

          <button
            type="button"
            disabled={broadcasting || !status?.hasToken}
            onClick={() => void handleBroadcastNow()}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
          >
            {broadcasting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>Send Link Now</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchStatus(false)}
            className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {status?.hasToken && status.tokenSource === 'panel' && (
            <button
              type="button"
              disabled={disconnecting}
              onClick={() => void handleDisconnect()}
              className="min-h-[44px] px-4 rounded-xl bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 ml-auto"
            >
              <Trash2 className="w-4 h-4" />
              <span>Disconnect</span>
            </button>
          )}
        </div>
      </form>

      {/* Active Bot Subscribers List */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">
              Active Bot Users ({status?.subscriberCount ?? 0})
            </h3>
            <p className="text-[11px] text-slate-500">
              Every user who clicks /start on your Telegram bot receives the link immediately and again automatically every {status?.config.intervalMinutes ?? intervalMinutes} minutes.
            </p>
          </div>
          {status?.lastPollAt && (
            <span className="text-[11px] font-mono text-slate-400">
              Last check: {new Date(status.lastPollAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        {!status || status.subscribers.length === 0 ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-5 text-center text-xs text-slate-500">
            No bot users yet. Connect your token above, turn on Bot Active, and tap <strong>/start</strong> inside your Telegram bot to test it!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[440px]">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-mono uppercase text-slate-500">
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 px-2">Joined</th>
                  <th className="py-2 px-2">Last Auto-Send</th>
                  <th className="py-2 pl-2 text-right">Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {status.subscribers.map((s) => (
                  <tr key={s.chatId}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">
                        {s.firstName}{' '}
                        {s.username && (
                          <span className="font-mono text-[11px] text-cyan-700">
                            @{s.username}
                          </span>
                        )}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500">
                      {new Date(s.joinedAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500">
                      {s.lastSentAt
                        ? new Date(s.lastSentAt).toLocaleTimeString()
                        : 'Pending'}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono font-bold text-emerald-700 tabular-nums">
                      {s.sendCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
