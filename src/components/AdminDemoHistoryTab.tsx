import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FlaskConical,
  Lock,
  Search,
  Smartphone,
  Trash2,
  Users,
} from 'lucide-react';
import { deleteDemoSessionAsAdmin } from '../services/demoTestStore';
import { DemoTestSession, formatProductTypeLabel } from '../types/store';

interface AdminDemoHistoryTabProps {
  sessions: DemoTestSession[];
  onNotify: (msg: string) => void;
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? '').replace(/"/g, '""');
  const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${guarded}"`;
}

function formatDateTime(iso?: string): string {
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

export function AdminDemoHistoryTab({
  sessions,
  onNotify,
}: AdminDemoHistoryTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'completed' | 'expired'
  >('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const uniqueUsers = new Set(sessions.map((s) => s.userId)).size;
    const completed = sessions.filter((s) => s.status === 'completed').length;
    const expired = sessions.filter((s) => s.status === 'expired').length;
    const active = sessions.filter((s) => s.status === 'active').length;
    return {
      total: sessions.length,
      uniqueUsers,
      completed,
      expired,
      active,
    };
  }, [sessions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.userName.toLowerCase().includes(q) ||
        (s.username || '').toLowerCase().includes(q) ||
        (s.userContact || '').toLowerCase().includes(q) ||
        s.userId.toLowerCase().includes(q) ||
        s.productTitle.toLowerCase().includes(q) ||
        (s.deviceHint || '').toLowerCase().includes(q)
      );
    });
  }, [sessions, search, statusFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Session ID',
      'User Name',
      'Username',
      'Contact / Email',
      'User Kind',
      'User ID',
      'Device',
      'Product Title',
      'Format',
      'Status',
      'Wins Shown',
      'Max Wins',
      'Started At',
      'Ends At',
      'Completed At',
    ];
    const rows = filtered.map((s) => [
      s.id,
      s.userName,
      s.username || '',
      s.userContact || '',
      s.userKind,
      s.userId,
      s.deviceHint || '',
      s.productTitle,
      s.productFormat,
      s.status,
      s.winsShown,
      s.maxWins,
      s.startedAt,
      s.endsAt,
      s.completedAt || '',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map(csvSafeCell).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expert-store-demo-history-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Demo history exported to CSV');
  };

  const handleResetLock = async (session: DemoTestSession) => {
    setDeletingId(session.id);
    try {
      await deleteDemoSessionAsAdmin(session.id);
      setConfirmResetId(null);
      onNotify(
        `Demo lock reset for ${session.userName} on ${session.productTitle}`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to reset demo lock.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <FlaskConical className="w-4 h-4 text-cyan-600" />
            <span>Total Demos</span>
          </div>
          <p className="mt-1.5 font-display font-extrabold text-2xl text-slate-900 tabular-nums">
            {stats.total}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Users className="w-4 h-4 text-violet-600" />
            <span>Unique Testers</span>
          </div>
          <p className="mt-1.5 font-display font-extrabold text-2xl text-slate-900 tabular-nums">
            {stats.uniqueUsers}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Completed (4/4)</span>
          </div>
          <p className="mt-1.5 font-display font-extrabold text-2xl text-emerald-700 tabular-nums">
            {stats.completed}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Clock className="w-4 h-4 text-amber-600" />
            <span>Time Up / Active</span>
          </div>
          <p className="mt-1.5 font-display font-extrabold text-2xl text-slate-900 tabular-nums">
            {stats.expired}
            <span className="text-sm font-mono font-semibold text-cyan-600 ml-1">
              ({stats.active} live)
            </span>
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              Demo Test History (Who Tested What)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every 1-time predictor demo is locked per user &amp; product. Reset a row only if you want to allow someone to test again.
            </p>
          </div>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, email, guest ID, device, or product..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-violet-600 focus:outline-none text-xs sm:text-sm"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(['all', 'completed', 'active', 'expired'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold capitalize whitespace-nowrap shrink-0 transition-colors ${
                  statusFilter === st
                    ? 'bg-violet-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* History List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <FlaskConical className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="font-display font-semibold text-sm text-slate-700">
            No demo test history yet
          </p>
          <p className="text-xs text-slate-500 mt-1">
            When visitors open any predictor in the Demo Test tab, their full record will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((s) => {
            const badgeStyle =
              s.status === 'completed'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : s.status === 'active'
                ? 'bg-cyan-50 border-cyan-200 text-cyan-700'
                : 'bg-amber-50 border-amber-200 text-amber-800';
            const badgeLabel =
              s.status === 'completed'
                ? 'Completed · Locked'
                : s.status === 'active'
                ? 'Live / Active'
                : 'Time Up · Locked';

            return (
              <div
                key={s.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-bold text-sm text-slate-900">
                      {s.userName}
                    </span>
                    {s.username && (
                      <span className="text-xs font-mono text-violet-700">
                        @{s.username}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-mono font-semibold text-slate-600 uppercase">
                      {s.userKind}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 ${badgeStyle}`}
                    >
                      {s.status !== 'active' && <Lock className="w-2.5 h-2.5" />}
                      <span>{badgeLabel}</span>
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-slate-800 truncate">
                    Product: {s.productTitle}{' '}
                    <span className="font-mono font-normal text-slate-500">
                      ({formatProductTypeLabel(s.productFormat)})
                    </span>
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span className="font-mono font-semibold text-emerald-700">
                      Wins: {s.winsShown}/{s.maxWins}
                    </span>
                    <span>Started: {formatDateTime(s.startedAt)}</span>
                    {s.completedAt && (
                      <span>Locked: {formatDateTime(s.completedAt)}</span>
                    )}
                    {s.userContact && (
                      <span className="font-mono">{s.userContact}</span>
                    )}
                    {s.deviceHint && (
                      <span className="inline-flex items-center gap-1">
                        <Smartphone className="w-3 h-3" />
                        <span>{s.deviceHint}</span>
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-400">
                      ID: {s.userId.slice(0, 14)}
                      {s.userId.length > 14 ? '…' : ''}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {confirmResetId === s.id ? (
                    <>
                      <button
                        type="button"
                        disabled={deletingId === s.id}
                        onClick={() => void handleResetLock(s)}
                        className="min-h-[36px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold"
                      >
                        {deletingId === s.id ? 'Resetting...' : 'Confirm Reset'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetId(null)}
                        className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResetId(s.id)}
                      className="min-h-[38px] px-3 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5"
                      title="Delete record to allow this user 1 more demo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Reset Lock</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
