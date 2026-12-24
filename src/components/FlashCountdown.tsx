import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

interface FlashCountdownProps {
  endsAt?: string;
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function FlashCountdown({ endsAt }: FlashCountdownProps) {
  const targetMs = endsAt ? Date.parse(endsAt) : NaN;
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!Number.isFinite(targetMs) || targetMs <= Date.now()) return;

    let timer: number | null = null;

    const start = () => {
      if (timer !== null || document.hidden) return;
      setNowMs(Date.now());
      timer = window.setInterval(() => {
        const next = Date.now();
        setNowMs(next);
        if (next >= targetMs && timer !== null) {
          window.clearInterval(timer);
          timer = null;
        }
      }, 1000);
    };

    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        start();
      }
    };

    start();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [targetMs]);

  if (!Number.isFinite(targetMs)) return null;
  const remaining = targetMs - nowMs;
  if (remaining <= 0) return null;

  return (
    <div
      className="relative shrink-0 inline-flex items-center gap-1 rounded-lg bg-cyan-400/15 border border-cyan-300/40 px-2 py-1 text-[10px] sm:text-[11px] font-mono font-bold text-cyan-100 tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
      title="Flash offer ends when timer hits zero"
    >
      <Clock className="w-3 h-3 text-cyan-300 shrink-0" />
      <span>{formatRemaining(remaining)}</span>
    </div>
  );
}
