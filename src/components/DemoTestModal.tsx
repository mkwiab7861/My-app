import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FlaskConical,
  Lock,
  Play,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Timer,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import {
  DEMO_DURATION_SECONDS,
  DEMO_MAX_WINS,
  resolveProductDemoPredictorUrl,
  updateDemoSessionProgress,
} from '../services/demoTestStore';
import {
  convertPkrToInr,
  DemoTestSession,
  formatProductTypeLabel,
  Product,
} from '../types/store';
import { ResilientImage } from './ResilientImage';

interface DemoRoundPreview {
  roundNumber: number;
  periodId: string;
  size: 'BIG' | 'SMALL';
  color: 'GREEN' | 'RED';
  number: number;
  confidence: number;
}

interface DemoTestModalProps {
  product: Product;
  session: DemoTestSession;
  pkrPerInrRate?: number;
  onSessionUpdated: (updated: DemoTestSession) => void;
  onBuyNow: (product: Product) => void;
  onDownloadFree: (product: Product) => void;
  onClose: () => void;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function generateDeterministicRounds(
  productId: string,
  startedAtIso: string
): DemoRoundPreview[] {
  const baseSeed = hashSeed(`${productId}:${startedAtIso.slice(0, 16)}`);
  const now = new Date(startedAtIso);
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}${String(now.getDate()).padStart(2, '0')}`;
  const basePeriod = 100010400 + (baseSeed % 450);

  return Array.from({ length: DEMO_MAX_WINS }, (_, idx) => {
    const s = hashSeed(`${baseSeed}-r-${idx}`);
    const number = s % 10;
    const size: 'BIG' | 'SMALL' = number >= 5 ? 'BIG' : 'SMALL';
    const color: 'GREEN' | 'RED' = number % 2 === 1 ? 'GREEN' : 'RED';
    const confidence = 89 + (s % 9);
    return {
      roundNumber: idx + 1,
      periodId: `${datePart}${basePeriod + idx}`,
      size,
      color,
      number,
      confidence,
    };
  });
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTimestamp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function DemoTestModal({
  product,
  session,
  pkrPerInrRate,
  onSessionUpdated,
  onBuyNow,
  onDownloadFree,
  onClose,
}: DemoTestModalProps) {
  const realPredictor = useMemo(
    () => resolveProductDemoPredictorUrl(product),
    [product]
  );

  const [liveSession, setLiveSession] = useState<DemoTestSession>(session);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const endMs = new Date(session.endsAt).getTime();
    if (!Number.isFinite(endMs)) return DEMO_DURATION_SECONDS;
    return Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
  });
  const [phase, setPhase] = useState<'scanning' | 'signal' | 'won'>('scanning');
  const [activeRoundIdx, setActiveRoundIdx] = useState<number>(() =>
    Math.min(session.winsShown, DEMO_MAX_WINS - 1)
  );
  const [isFinalizing, setIsFinalizing] = useState(false);

  const liveSessionRef = useRef<DemoTestSession>(liveSession);
  liveSessionRef.current = liveSession;

  const isLocked =
    liveSession.status === 'completed' ||
    liveSession.status === 'expired' ||
    liveSession.winsShown >= DEMO_MAX_WINS ||
    remainingSeconds <= 0;

  const rounds = useMemo(
    () => generateDeterministicRounds(product.id, liveSession.startedAt),
    [product.id, liveSession.startedAt]
  );

  const priceInr = convertPkrToInr(product.pricePkr, pkrPerInrRate);

  const persistProgress = useCallback(
    async (winsShown: number, status: DemoTestSession['status']) => {
      const current = liveSessionRef.current;
      if (current.status === 'completed' || current.status === 'expired') {
        return current;
      }
      const next = await updateDemoSessionProgress({
        session: current,
        winsShown,
        status,
      });
      setLiveSession(next);
      onSessionUpdated(next);
      return next;
    },
    [onSessionUpdated]
  );

  const recordRealWin = useCallback(() => {
    const current = liveSessionRef.current;
    if (current.status !== 'active') return;
    if (current.winsShown >= DEMO_MAX_WINS) return;
    const nextWins = Math.min(DEMO_MAX_WINS, current.winsShown + 1);
    const nextStatus: DemoTestSession['status'] =
      nextWins >= DEMO_MAX_WINS ? 'completed' : 'active';
    void persistProgress(nextWins, nextStatus);
  }, [persistProgress]);

  const lockExpired = useCallback(async () => {
    if (isFinalizing) return;
    const current = liveSessionRef.current;
    if (current.status !== 'active') return;
    setIsFinalizing(true);
    try {
      await persistProgress(
        current.winsShown,
        current.winsShown >= DEMO_MAX_WINS ? 'completed' : 'expired'
      );
    } finally {
      setIsFinalizing(false);
    }
  }, [isFinalizing, persistProgress]);

  // Strict countdown bound to session.endsAt (refreshing never resets timer)
  useEffect(() => {
    if (liveSession.status !== 'active') {
      setRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const endMs = new Date(liveSessionRef.current.endsAt).getTime();
      const left = Number.isFinite(endMs)
        ? Math.max(0, Math.ceil((endMs - Date.now()) / 1000))
        : 0;
      setRemainingSeconds(left);
      if (left <= 0 && liveSessionRef.current.status === 'active') {
        void lockExpired();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [liveSession.status, lockExpired]);

  // Auto win detection from the real predictor iframe via postMessage (strict origin check)
  useEffect(() => {
    if (!realPredictor || isLocked) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== realPredictor.origin) return;
      const data = event.data;
      const isWin =
        data === 'EXPERT_DEMO_WIN' ||
        (data &&
          typeof data === 'object' &&
          (data.type === 'EXPERT_DEMO_WIN' ||
            data.event === 'win' ||
            data.win === true));
      if (isWin) {
        recordRealWin();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [realPredictor, isLocked, recordRealWin]);

  // Fallback simulation loop only when no real predictor URL is attached yet
  useEffect(() => {
    if (realPredictor || isLocked) return;
    if (liveSession.winsShown >= DEMO_MAX_WINS) return;

    setPhase('scanning');

    const signalTimer = window.setTimeout(() => {
      setPhase('signal');
    }, 1800);

    const winTimer = window.setTimeout(() => {
      setPhase('won');
      const nextWins = Math.min(DEMO_MAX_WINS, activeRoundIdx + 1);
      if (nextWins > liveSessionRef.current.winsShown) {
        const nextStatus =
          nextWins >= DEMO_MAX_WINS ? 'completed' : 'active';
        void persistProgress(nextWins, nextStatus);
      }
    }, 4300);

    return () => {
      window.clearTimeout(signalTimer);
      window.clearTimeout(winTimer);
    };
  }, [realPredictor, activeRoundIdx, isLocked, liveSession.winsShown, persistProgress]);

  useEffect(() => {
    if (realPredictor || isLocked || phase !== 'won') return;
    if (activeRoundIdx + 1 >= DEMO_MAX_WINS) return;

    const nextTimer = window.setTimeout(() => {
      setActiveRoundIdx((prev) => Math.min(DEMO_MAX_WINS - 1, prev + 1));
    }, 3600);
    return () => window.clearTimeout(nextTimer);
  }, [realPredictor, phase, activeRoundIdx, isLocked]);

  const handleNextRoundNow = () => {
    if (isLocked) return;
    if (phase === 'won' && activeRoundIdx + 1 < DEMO_MAX_WINS) {
      setActiveRoundIdx((prev) => prev + 1);
    } else if (phase !== 'won') {
      setPhase('won');
      const nextWins = Math.min(DEMO_MAX_WINS, activeRoundIdx + 1);
      if (nextWins > liveSessionRef.current.winsShown) {
        void persistProgress(
          nextWins,
          nextWins >= DEMO_MAX_WINS ? 'completed' : 'active'
        );
      }
    }
  };

  const currentRound = rounds[Math.min(activeRoundIdx, rounds.length - 1)];
  const revealedHistory = rounds.slice(0, liveSession.winsShown);
  const clockClass =
    remainingSeconds <= 15
      ? 'bg-rose-500/20 border-rose-400/60 text-rose-200 animate-pulse'
      : remainingSeconds <= 45
      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
      : 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200';

  const modalMaxWidth = realPredictor && !isLocked ? 'max-w-3xl' : 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Demo Test for ${product.title}`}
    >
      <div
        className={`relative w-full ${modalMaxWidth} max-h-[94vh] flex flex-col overflow-hidden rounded-2xl bg-slate-950 border border-slate-700/80 text-white shadow-2xl`}
      >
        {/* Sticky Header */}
        <div className="shrink-0 bg-slate-950/95 border-b border-slate-800 px-3.5 sm:px-4 py-2.5 flex items-center gap-2.5 sm:gap-3">
          <div className="w-9 h-9 rounded-xl overflow-hidden bg-slate-800 shrink-0 border border-slate-700">
            <ResilientImage
              src={product.previewImage}
              alt={product.title}
              format={product.format}
              fallbackTitle={product.title}
              fillBackdrop
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-bold uppercase tracking-wider">
                <FlaskConical className="w-3 h-3 shrink-0" />
                <span>{realPredictor ? 'Real Predictor Demo' : '1-Time Demo'}</span>
              </span>
              <span className="hidden sm:inline text-[10px] font-mono text-slate-400">
                {formatProductTypeLabel(product.format)}
              </span>
            </div>
            <h2 className="font-display font-bold text-xs sm:text-sm text-white truncate mt-0.5">
              {product.title}
            </h2>
          </div>

          {!isLocked && (
            <div
              className={`px-2 py-1 rounded-xl border text-[11px] sm:text-xs font-mono font-bold tabular-nums inline-flex items-center gap-1 shrink-0 ${clockClass}`}
              title="Remaining demo time"
            >
              <Timer className="w-3.5 h-3.5 shrink-0" />
              <span>{formatClock(remainingSeconds)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close demo test"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {isLocked ? (
          /* LOCKED / COMPLETED PAYWALL — iframe is completely unmounted! */
          <div className="overflow-y-auto p-4 sm:p-6 space-y-4 text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-500/25 to-rose-500/20 border border-amber-400/45 text-amber-300 flex items-center justify-center mx-auto shadow-lg">
              <Lock className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-400/40 text-rose-200 text-[11px] font-bold uppercase tracking-wider">
                Demo Closed · Locked Forever
              </span>
              <h3 className="font-display font-extrabold text-xl text-white">
                {liveSession.winsShown >= DEMO_MAX_WINS
                  ? `Demo Complete (${liveSession.winsShown}/${DEMO_MAX_WINS} Wins Complete)`
                  : 'Free 3-Minute Demo Ended'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
                Aapka is predictor ka 1-time free demo test complete ho chuka hai.
                Security rule ke mutabiq ye demo dobara open nahi hoga — full lifetime access ke liye abhi Buy Now karein!
              </p>
            </div>

            <div className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 text-left space-y-2 max-w-md mx-auto">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Saved Demo Record</span>
                </span>
                <span className="font-mono text-emerald-300">
                  {liveSession.winsShown}/{DEMO_MAX_WINS} Wins
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
                <div>
                  <p className="text-slate-500">User</p>
                  <p className="font-semibold truncate">{liveSession.userName}</p>
                </div>
                <div>
                  <p className="text-slate-500">Status</p>
                  <p className="font-semibold text-amber-300">
                    {liveSession.status === 'expired'
                      ? 'Time Expired'
                      : 'Completed (Used)'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Started</p>
                  <p className="font-mono text-[10px] sm:text-[11px]">
                    {formatTimestamp(liveSession.startedAt)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Locked At</p>
                  <p className="font-mono text-[10px] sm:text-[11px]">
                    {formatTimestamp(liveSession.completedAt || liveSession.endsAt)}
                  </p>
                </div>
              </div>
            </div>

            {!realPredictor && revealedHistory.length > 0 && (
              <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-left space-y-1.5 max-w-md mx-auto">
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Demo Results Shown
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {revealedHistory.map((r) => (
                    <div
                      key={r.periodId}
                      className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 flex items-center justify-between text-[11px]"
                    >
                      <span className="font-mono text-slate-400">
                        #{r.roundNumber} · {r.size}
                      </span>
                      <span className="inline-flex items-center gap-0.5 font-bold text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>WIN</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 pt-1 max-w-md mx-auto">
              {product.isFree ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDownloadFree(product);
                  }}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Download Free Full Version</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onBuyNow(product);
                  }}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-gradient-to-r from-violet-600 to-teal-500 hover:from-violet-500 hover:to-teal-400 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>
                    Buy Now &amp; Unlock Full Predictor — ₹
                    {priceInr.toLocaleString('en-IN')}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
              >
                Back to Store
              </button>
            </div>
          </div>
        ) : realPredictor ? (
          /* REAL PREDICTOR IFRAME MODE — automatically destroyed at 4 wins or 00:00 */
          <>
            <div className="shrink-0 bg-cyan-950/60 border-b border-cyan-500/30 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Real Predictor Test · Wins: {liveSession.winsShown} / {DEMO_MAX_WINS}
                </span>
              </span>
              <span className="text-cyan-100/80">
                4 wins complete ya 3 min khatam hote hi demo auto-lock ho jayega.
              </span>
            </div>

            <div className="flex-1 min-h-[56vh] sm:min-h-[62vh] bg-white relative">
              <iframe
                key={liveSession.id}
                src={realPredictor.url}
                title={`Real Demo Predictor — ${product.title}`}
                sandbox="allow-scripts allow-same-origin allow-forms"
                referrerPolicy="no-referrer"
                className="w-full h-full min-h-[56vh] sm:min-h-[62vh] border-0"
              />
            </div>

            <div className="shrink-0 bg-slate-950 border-t border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex-1 min-w-[160px] space-y-1">
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-teal-300 transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        (liveSession.winsShown / DEMO_MAX_WINS) * 100
                      )}%`,
                    }}
                  />
                </div>
                <p className="text-[10px] text-slate-400">
                  Win complete hone par button dabain ({liveSession.winsShown}/{DEMO_MAX_WINS}) — 4th win par auto-close!
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={recordRealWin}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {liveSession.winsShown + 1 >= DEMO_MAX_WINS
                      ? 'Win #4 (Finish)'
                      : `Mark Win (+1)`}
                  </span>
                </button>
                {!product.isFree && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBuyNow(product);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-xs font-bold"
                  >
                    Buy ₹{priceInr}
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          /* FALLBACK PREVIEW (Paid product has no demoPredictorUrl attached yet) */
          <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-100">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <p className="leading-snug">
                <strong>Interactive Demo Preview:</strong> Owner ne is product ka alag{' '}
                <strong>Real Live Predictor Demo URL</strong> abhi Admin Panel mein attach nahi kiya hai.
                Attach hote hi aapka asal predictor seedha yahan 3 min / 4 wins ke liye open hoga!
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>
                    Wins Shown: {liveSession.winsShown} / {DEMO_MAX_WINS}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Round {Math.min(activeRoundIdx + 1, DEMO_MAX_WINS)} of {DEMO_MAX_WINS}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-teal-300 transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      (liveSession.winsShown / DEMO_MAX_WINS) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/60 border border-slate-700/80 p-5 text-center space-y-3 shadow-inner">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>PERIOD: {currentRound.periodId}</span>
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <TrendingUp className="w-3 h-3" />
                  <span>PREVIEW</span>
                </span>
              </div>

              {phase === 'scanning' ? (
                <div className="py-6 space-y-3">
                  <div className="w-12 h-12 rounded-full border-2 border-cyan-400/30 border-t-cyan-300 animate-spin mx-auto" />
                  <p className="font-display font-bold text-base text-cyan-200">
                    Analyzing Pattern Sequence...
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Preparing demo signal #{currentRound.roundNumber} of {DEMO_MAX_WINS}
                  </p>
                </div>
              ) : (
                <div className="py-3 space-y-3">
                  <div className="flex items-center justify-center gap-2.5">
                    <span
                      className={`px-4 py-1.5 rounded-xl font-display font-extrabold text-xl tracking-wide border ${
                        currentRound.size === 'BIG'
                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                          : 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      }`}
                    >
                      {currentRound.size}
                    </span>
                    <span
                      className={`px-4 py-1.5 rounded-xl font-display font-extrabold text-xl tracking-wide border ${
                        currentRound.color === 'GREEN'
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                      }`}
                    >
                      {currentRound.color}
                    </span>
                    <span className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-600 font-mono font-extrabold text-xl flex items-center justify-center text-white">
                      {currentRound.number}
                    </span>
                  </div>

                  <p className="text-xs font-mono text-slate-300">
                    Preview Confidence:{' '}
                    <span className="font-bold text-cyan-300">
                      {currentRound.confidence}%
                    </span>
                  </p>

                  {phase === 'won' ? (
                    <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-xs font-extrabold tracking-wide shadow-sm">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        DEMO WIN #{currentRound.roundNumber} / {DEMO_MAX_WINS}
                      </span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-600 text-slate-200 text-[11px] font-medium">
                      <Clock className="w-3.5 h-3.5 animate-pulse text-amber-300" />
                      <span>Waiting for demo round result...</span>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleNextRoundNow}
                  className="flex-1 min-h-[42px] px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>
                    {phase === 'won'
                      ? activeRoundIdx + 1 >= DEMO_MAX_WINS
                        ? 'Finish Demo'
                        : 'Next Demo Signal'
                      : 'Reveal Demo Result'}
                  </span>
                </button>
                {!product.isFree && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBuyNow(product);
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-xs font-bold shrink-0"
                  >
                    Buy ₹{priceInr}
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-semibold text-slate-200">
                  Demo Round History (Auto-Saved)
                </span>
                <span className="font-mono">
                  {revealedHistory.length} / {DEMO_MAX_WINS}
                </span>
              </div>
              {revealedHistory.length === 0 ? (
                <p className="text-[11px] text-slate-500 py-2 text-center">
                  First demo signal result will appear here shortly...
                </p>
              ) : (
                <div className="space-y-1.5">
                  {revealedHistory.map((r) => (
                    <div
                      key={r.periodId}
                      className="flex items-center justify-between rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-[11px]"
                    >
                      <span className="font-mono text-slate-400">
                        #{r.roundNumber} · {r.periodId.slice(-5)}
                      </span>
                      <span className="font-bold text-slate-200">
                        {r.size} · {r.color} ({r.number})
                      </span>
                      <span className="inline-flex items-center gap-1 font-extrabold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>WIN</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
