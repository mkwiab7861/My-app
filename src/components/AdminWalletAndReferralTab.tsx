import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Gift,
  Save,
  Search,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  convertPkrToInr,
  DEFAULT_PKR_PER_INR,
  Order,
  ReferralSettings,
  UserProfile,
  WalletTransaction,
} from '../types/store';
import {
  adminAdjustUserWallet,
  adminProcessWalletTransaction,
} from '../services/walletStore';
import {
  PaymentScreenshotLightbox,
  PaymentScreenshotThumbButton,
  ScreenshotLightboxTarget,
} from './PaymentScreenshotProof';

interface AdminWalletAndReferralTabProps {
  referralSettings: ReferralSettings;
  transactions: WalletTransaction[];
  members: UserProfile[];
  orders: Order[];
  pkrPerInrRate?: number;
  onSaveSettings: (next: ReferralSettings) => Promise<void>;
  onNotify: (msg: string) => void;
}

type TxFilter = 'pending' | 'all' | 'deposit' | 'withdraw' | 'referral';
type RefReportView = 'members' | 'referrers';

export function AdminWalletAndReferralTab({
  referralSettings,
  transactions,
  members,
  orders,
  pkrPerInrRate,
  onSaveSettings,
  onNotify,
}: AdminWalletAndReferralTabProps) {
  const [draft, setDraft] = useState<ReferralSettings>(referralSettings);
  const [savingSettings, setSavingSettings] = useState(false);

  const [filter, setFilter] = useState<TxFilter>('pending');
  const [refReportView, setRefReportView] = useState<RefReportView>('members');
  const [refSearch, setRefSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [screenshotTarget, setScreenshotTarget] =
    useState<ScreenshotLightboxTarget | null>(null);

  // Manual adjustment state
  const [adjMemberId, setAdjMemberId] = useState('');
  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  useEffect(() => {
    setDraft(referralSettings);
  }, [referralSettings]);

  const stats = useMemo(() => {
    const pendingDeposits = transactions.filter(
      (t) => t.type === 'deposit' && t.status === 'Pending'
    );
    const pendingWithdraws = transactions.filter(
      (t) => t.type === 'withdraw' && t.status === 'Pending'
    );
    const totalReferralPaid = transactions
      .filter((t) => t.type === 'referral_commission' && t.status === 'Approved')
      .reduce((s, t) => s + t.amountInr, 0);
    const totalDepositsApproved = transactions
      .filter((t) => t.type === 'deposit' && t.status === 'Approved')
      .reduce((s, t) => s + t.amountInr, 0);
    return {
      pendingCount: pendingDeposits.length + pendingWithdraws.length,
      pendingDepositsCount: pendingDeposits.length,
      pendingWithdrawsCount: pendingWithdraws.length,
      totalReferralPaid,
      totalDepositsApproved,
    };
  }, [transactions]);

  const filtered = useMemo(() => {
    if (filter === 'pending') return transactions.filter((t) => t.status === 'Pending');
    if (filter === 'deposit') return transactions.filter((t) => t.type === 'deposit');
    if (filter === 'withdraw') return transactions.filter((t) => t.type === 'withdraw');
    if (filter === 'referral')
      return transactions.filter((t) => t.type === 'referral_commission');
    return transactions;
  }, [transactions, filter]);

  const inrRate =
    typeof pkrPerInrRate === 'number' && pkrPerInrRate > 0
      ? pkrPerInrRate
      : DEFAULT_PKR_PER_INR;

  // Build real-time per-referred-user & per-referrer report directly from live members + orders
  const referralReport = useMemo(() => {
    const memberById = new Map(members.map((m) => [m.id, m]));
    const rowsMap = new Map<
      string,
      {
        key: string;
        userId: string;
        name: string;
        username?: string;
        isGuest: boolean;
        joinedAt: string;
        referrerUserId: string;
        referrerCode: string;
        referrerName: string;
        totalOrders: number;
        approvedOrders: number;
        paidInr: number;
        pendingInr: number;
        commissionInr: number;
      }
    >();

    // 1. Seed with every member who signed up under someone's referral link
    members.forEach((m) => {
      if (!m.referredByUserId && !m.referredByCode) return;
      const refUid = m.referredByUserId || m.referredByCode || '';
      const sponsor = m.referredByUserId
        ? memberById.get(m.referredByUserId)
        : undefined;
      rowsMap.set(m.id, {
        key: m.id,
        userId: m.id,
        name: m.name,
        username: m.username,
        isGuest: false,
        joinedAt: m.signedInAt,
        referrerUserId: refUid,
        referrerCode:
          m.referredByCode || sponsor?.username || m.referredByName || 'member',
        referrerName:
          sponsor?.name || m.referredByName || m.referredByCode || 'Member',
        totalOrders: 0,
        approvedOrders: 0,
        paidInr: 0,
        pendingInr: 0,
        commissionInr: 0,
      });
    });

    // 2. Fold in every order attributed to a referrer (covers both members & guests)
    orders.forEach((o) => {
      const m = memberById.get(o.userId);
      const refUid = o.referredByUserId || m?.referredByUserId || '';
      const refCode = o.referredByCode || m?.referredByCode || '';
      if (!refUid && !refCode) return;

      const orderInr = convertPkrToInr(o.totalPkr, inrRate);
      const isApproved = o.status === 'Verified / Approved';
      const commInr = o.referralCredited
        ? Math.max(0, Number(o.referralCommissionInr) || 0)
        : 0;

      let row = rowsMap.get(o.userId);
      if (!row) {
        const sponsor = refUid ? memberById.get(refUid) : undefined;
        row = {
          key: o.userId,
          userId: o.userId,
          name: o.buyerName || m?.name || 'Buyer',
          username: o.buyerUsername || m?.username,
          isGuest: o.userId.startsWith('g_'),
          joinedAt: m?.signedInAt || o.createdAt,
          referrerUserId: refUid || refCode,
          referrerCode: refCode || sponsor?.username || 'member',
          referrerName: sponsor?.name || m?.referredByName || refCode || 'Member',
          totalOrders: 0,
          approvedOrders: 0,
          paidInr: 0,
          pendingInr: 0,
          commissionInr: 0,
        };
        rowsMap.set(o.userId, row);
      }

      row.totalOrders += 1;
      if (isApproved) {
        row.approvedOrders += 1;
        row.paidInr += orderInr;
      } else {
        row.pendingInr += orderInr;
      }
      row.commissionInr += commInr;
    });

    const memberRows = Array.from(rowsMap.values()).sort((a, b) => {
      if (b.paidInr !== a.paidInr) return b.paidInr - a.paidInr;
      if (b.totalOrders !== a.totalOrders) return b.totalOrders - a.totalOrders;
      return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
    });

    // 3. Aggregate by Referrer (Sponsor)
    const refMap = new Map<
      string,
      {
        referrerUserId: string;
        referrerCode: string;
        referrerName: string;
        invitedCount: number;
        approvedOrders: number;
        totalOrders: number;
        paidInr: number;
        pendingInr: number;
        commissionInr: number;
        invitedLabels: string[];
      }
    >();

    memberRows.forEach((r) => {
      const k = r.referrerUserId || r.referrerCode;
      let grp = refMap.get(k);
      if (!grp) {
        grp = {
          referrerUserId: r.referrerUserId,
          referrerCode: r.referrerCode,
          referrerName: r.referrerName,
          invitedCount: 0,
          approvedOrders: 0,
          totalOrders: 0,
          paidInr: 0,
          pendingInr: 0,
          commissionInr: 0,
          invitedLabels: [],
        };
        refMap.set(k, grp);
      }
      grp.invitedCount += 1;
      grp.approvedOrders += r.approvedOrders;
      grp.totalOrders += r.totalOrders;
      grp.paidInr += r.paidInr;
      grp.pendingInr += r.pendingInr;
      grp.commissionInr += r.commissionInr;
      grp.invitedLabels.push(r.username ? `@${r.username}` : r.name);
    });

    const referrerRows = Array.from(refMap.values()).sort((a, b) => {
      if (b.paidInr !== a.paidInr) return b.paidInr - a.paidInr;
      return b.invitedCount - a.invitedCount;
    });

    const totals = memberRows.reduce(
      (acc, r) => {
        acc.signups += r.isGuest ? 0 : 1;
        acc.totalEntries += 1;
        acc.approvedOrders += r.approvedOrders;
        acc.paidInr += r.paidInr;
        acc.pendingInr += r.pendingInr;
        acc.commissionInr += r.commissionInr;
        return acc;
      },
      {
        signups: 0,
        totalEntries: 0,
        approvedOrders: 0,
        paidInr: 0,
        pendingInr: 0,
        commissionInr: 0,
      }
    );

    return { memberRows, referrerRows, totals };
  }, [members, orders, inrRate]);

  const filteredMemberRows = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    if (!q) return referralReport.memberRows;
    return referralReport.memberRows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.username || '').toLowerCase().includes(q) ||
        r.referrerCode.toLowerCase().includes(q) ||
        r.referrerName.toLowerCase().includes(q)
    );
  }, [referralReport.memberRows, refSearch]);

  const filteredReferrerRows = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    if (!q) return referralReport.referrerRows;
    return referralReport.referrerRows.filter(
      (r) =>
        r.referrerCode.toLowerCase().includes(q) ||
        r.referrerName.toLowerCase().includes(q) ||
        r.invitedLabels.some((lbl) => lbl.toLowerCase().includes(q))
    );
  }, [referralReport.referrerRows, refSearch]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await onSaveSettings(draft);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleProcessTx = async (
    tx: WalletTransaction,
    nextStatus: 'Approved' | 'Rejected'
  ) => {
    setBusyId(tx.id);
    try {
      await adminProcessWalletTransaction({
        tx,
        nextStatus,
        adminNote: noteById[tx.id],
      });
      onNotify(
        nextStatus === 'Approved'
          ? `${tx.type === 'deposit' ? 'Deposit' : 'Withdrawal'} ₹${tx.amountInr.toLocaleString('en-IN')} approved.`
          : `Request ${tx.id} rejected.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to process request.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAdjustWallet = async (e: FormEvent) => {
    e.preventDefault();
    const member = members.find((m) => m.id === adjMemberId);
    if (!member) {
      onNotify('Select a member first.');
      return;
    }
    const amt = Math.round(Number(adjAmount) || 0);
    if (amt <= 0) {
      onNotify('Enter a valid amount in INR.');
      return;
    }
    setAdjusting(true);
    try {
      await adminAdjustUserWallet({
        member,
        direction: adjDirection,
        amountInr: amt,
        note: adjNote.trim() || undefined,
      });
      setAdjAmount('');
      setAdjNote('');
      onNotify(
        `${adjDirection === 'credit' ? 'Credited' : 'Deducted'} ₹${amt.toLocaleString('en-IN')} for ${member.username ? `@${member.username}` : member.name}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Adjustment failed.');
    } finally {
      setAdjusting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-xs">
          <span className="text-xs text-slate-500 block">Pending Requests</span>
          <p className="mt-1 font-display font-extrabold text-2xl text-amber-700 tabular-nums">
            {stats.pendingCount}
          </p>
          <p className="text-[11px] text-slate-500">
            {stats.pendingDepositsCount} deposit · {stats.pendingWithdrawsCount} withdraw
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <span className="text-xs text-slate-500 block">Referral Rate</span>
          <p className="mt-1 font-display font-extrabold text-2xl text-violet-700 tabular-nums">
            {referralSettings.commissionPercent}%
          </p>
          <p className="text-[11px] text-slate-500">
            {referralSettings.enabled ? 'Active' : 'Paused'}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <span className="text-xs text-slate-500 block">Referral Paid</span>
          <p className="mt-1 font-display font-extrabold text-2xl text-emerald-700 tabular-nums">
            ₹{stats.totalReferralPaid.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-500">Lifetime bonuses</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <span className="text-xs text-slate-500 block">Deposits Approved</span>
          <p className="mt-1 font-display font-extrabold text-2xl text-slate-900 tabular-nums">
            ₹{stats.totalDepositsApproved.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-500">Verified top-ups</p>
        </div>
      </div>

      {/* Referral & Wallet Rules Form */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gift className="w-5 h-5 text-violet-700" />
            <h2 className="font-display font-bold text-base text-slate-900">
              Refer &amp; Earn Commission Settings
            </h2>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) =>
                setDraft({ ...draft, enabled: e.target.checked })
              }
              className="w-4 h-4 accent-emerald-600 rounded"
            />
            <span>Program Enabled</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Referral Commission (%)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              value={draft.commissionPercent}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  commissionPercent: Number(e.target.value) || 0,
                })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono font-semibold tabular-nums"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Min Deposit (INR ₹)
            </label>
            <input
              type="number"
              min={1}
              max={100000}
              value={draft.minDepositInr}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  minDepositInr: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono tabular-nums"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Min Withdraw (INR ₹)
            </label>
            <input
              type="number"
              min={1}
              max={100000}
              value={draft.minWithdrawInr}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  minWithdrawInr: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono tabular-nums"
              required
            />
          </div>
        </div>

        {/* Automatic Free Predictor Reward Goal */}
        <div className="rounded-xl bg-cyan-50/60 border border-cyan-200/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-semibold text-sm text-slate-900">
                Auto Free Predictor Challenge
              </h3>
              <p className="text-[11px] text-slate-600">
                When a member hits both goals, the bought predictor unlocks automatically FREE in their My Orders.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.rewardEnabled !== false}
                onChange={(e) =>
                  setDraft({ ...draft, rewardEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-cyan-600 rounded"
              />
              <span>Reward Enabled</span>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Required Team Invites
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.rewardRequiredInvites ?? 5}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    rewardRequiredInvites: Math.min(
                      100,
                      Math.max(1, Number(e.target.value) || 1)
                    ),
                  })
                }
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-cyan-200 bg-white focus:border-cyan-600 focus:outline-none text-sm font-mono font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Required Paid Buyers (From Team)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={draft.rewardRequiredBuyers ?? 2}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    rewardRequiredBuyers: Math.min(
                      50,
                      Math.max(1, Number(e.target.value) || 1)
                    ),
                  })
                }
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-cyan-200 bg-white focus:border-cyan-600 focus:outline-none text-sm font-mono font-semibold tabular-nums"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Blogger / Public Store URL (For Product &amp; Referral Links)
          </label>
          <input
            type="text"
            inputMode="url"
            maxLength={240}
            value={draft.publicSiteUrl || ''}
            onChange={(e) =>
              setDraft({ ...draft, publicSiteUrl: e.target.value })
            }
            placeholder="https://wingopredictorpropkr.blogspot.com/2026/12/expert-store.html"
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs sm:text-sm font-mono"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Har product ka direct link (<span className="font-mono">?p=PRODUCT_ID</span>) aur har member ka referral link (<span className="font-mono">?ref=UID</span>) isi Blogger URL ke sath khud banega. Khali chhorne par bhi yehi Blogger link default use hoga.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Member Note / Rules (Shown on Refer &amp; Earn page)
          </label>
          <input
            type="text"
            maxLength={300}
            value={draft.note || ''}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            placeholder="Share your link to earn commission on every verified purchase."
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={savingSettings}
          className="min-h-[44px] px-5 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>{savingSettings ? 'Saving...' : 'Save Referral & Wallet Settings'}</span>
        </button>
      </form>

      {/* REFERRAL NETWORK TRACKING (Who Joined Under Whom, Orders Paid, Purchasing & Profit) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Referral Tracking (Who Joined Under Whom)
              </h2>
              <p className="text-xs text-slate-500">
                Live breakdown of referred signups, paid orders, total purchasing, referrer commission profit, and net store revenue.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setRefReportView('members')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-all ${
                  refReportView === 'members'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Member ({referralReport.memberRows.length})
              </button>
              <button
                type="button"
                onClick={() => setRefReportView('referrers')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-all ${
                  refReportView === 'referrers'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Referrer ({referralReport.referrerRows.length})
              </button>
            </div>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
            <span className="text-[11px] text-slate-500 block">Referred Signups</span>
            <p className="font-display font-bold text-lg text-slate-900 tabular-nums">
              {referralReport.totals.signups}
            </p>
            <span className="text-[11px] text-slate-500">
              {referralReport.totals.approvedOrders} paid orders
            </span>
          </div>
          <div className="rounded-xl bg-violet-50 border border-violet-200/70 p-3">
            <span className="text-[11px] text-violet-700 block">Total Purchasing</span>
            <p className="font-display font-bold text-lg text-violet-900 tabular-nums">
              ₹{referralReport.totals.paidInr.toLocaleString('en-IN')}
            </p>
            {referralReport.totals.pendingInr > 0 && (
              <span className="text-[11px] text-amber-700 tabular-nums">
                +₹{referralReport.totals.pendingInr.toLocaleString('en-IN')} pending
              </span>
            )}
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200/70 p-3">
            <span className="text-[11px] text-emerald-700 block">Referrer Profit</span>
            <p className="font-display font-bold text-lg text-emerald-800 tabular-nums">
              ₹{referralReport.totals.commissionInr.toLocaleString('en-IN')}
            </p>
            <span className="text-[11px] text-emerald-700">Commission paid</span>
          </div>
          <div className="rounded-xl bg-slate-900 text-white p-3">
            <span className="text-[11px] text-slate-300 block">Net Store Profit</span>
            <p className="font-display font-bold text-lg tabular-nums">
              ₹
              {Math.max(
                0,
                referralReport.totals.paidInr - referralReport.totals.commissionInr
              ).toLocaleString('en-IN')}
            </p>
            <span className="text-[11px] text-slate-300">After commission</span>
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={refSearch}
            onChange={(e) => setRefSearch(e.target.value)}
            placeholder="Search member, @username, or referrer..."
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs"
          />
        </div>

        {refReportView === 'members' ? (
          filteredMemberRows.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No referred signups or attributed orders yet.
            </p>
          ) : (
            <div className="overflow-x-auto -mx-5 px-5 sm:mx-0 sm:px-0">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-mono uppercase text-slate-500">
                    <th className="py-2 pr-3">New User (Member / Guest)</th>
                    <th className="py-2 px-2">Joined Under</th>
                    <th className="py-2 px-2 text-right">Orders Paid</th>
                    <th className="py-2 px-2 text-right">Purchasing (₹)</th>
                    <th className="py-2 px-2 text-right">Referrer Profit</th>
                    <th className="py-2 pl-2 text-right">Net Store</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredMemberRows.map((row) => {
                    const netStore = Math.max(0, row.paidInr - row.commissionInr);
                    return (
                      <tr key={row.key} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold text-slate-900">
                            {row.name}
                            {row.username ? (
                              <span className="ml-1.5 font-mono text-[11px] text-violet-700">
                                @{row.username}
                              </span>
                            ) : row.isGuest ? (
                              <span className="ml-1.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                Guest
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">
                            Joined {new Date(row.joinedAt).toLocaleDateString()}
                          </p>
                        </td>
                        <td className="py-2.5 px-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[11px] font-semibold">
                            @{row.referrerCode}
                          </span>
                          {row.referrerName &&
                            row.referrerName.toLowerCase() !==
                              row.referrerCode.toLowerCase() && (
                              <span className="block text-[11px] text-slate-500 mt-0.5">
                                {row.referrerName}
                              </span>
                            )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          <span className="font-bold text-slate-900">
                            {row.approvedOrders}
                          </span>
                          <span className="text-slate-400">
                            {' '}
                            / {row.totalOrders}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          <span className="font-bold text-slate-900">
                            ₹{row.paidInr.toLocaleString('en-IN')}
                          </span>
                          {row.pendingInr > 0 && (
                            <span className="block text-[11px] text-amber-700">
                              +₹{row.pendingInr.toLocaleString('en-IN')} pending
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-700 tabular-nums">
                          +₹{row.commissionInr.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono font-semibold text-violet-800 tabular-nums">
                          ₹{netStore.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredReferrerRows.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No referrers found yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {filteredReferrerRows.map((grp) => {
              const netStore = Math.max(0, grp.paidInr - grp.commissionInr);
              return (
                <div
                  key={grp.referrerUserId || grp.referrerCode}
                  className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-sm text-slate-900">
                        {grp.referrerName}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200 text-violet-700 font-mono text-[11px] font-semibold">
                        @{grp.referrerCode}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                        {grp.invitedCount} invited
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      Team: {grp.invitedLabels.slice(0, 8).join(', ')}
                      {grp.invitedLabels.length > 8
                        ? ` +${grp.invitedLabels.length - 8} more`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono shrink-0 tabular-nums">
                    <div>
                      <span className="block text-[10px] text-slate-400">Orders</span>
                      <span className="font-bold text-slate-900">
                        {grp.approvedOrders}/{grp.totalOrders}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">Purchasing</span>
                      <span className="font-bold text-slate-900">
                        ₹{grp.paidInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-emerald-600">Profit</span>
                      <span className="font-bold text-emerald-700">
                        +₹{grp.commissionInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-violet-600">Net Store</span>
                      <span className="font-bold text-violet-800">
                        ₹{netStore.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Manual Wallet Credit / Deduct */}
      <form
        onSubmit={handleAdjustWallet}
        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5"
      >
        <div className="flex items-center gap-2">
          <Wallet className="w-4 h-4 text-emerald-700" />
          <h2 className="font-display font-bold text-sm text-slate-900">
            Manual Wallet Credit / Adjustment
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <select
            value={adjMemberId}
            onChange={(e) => setAdjMemberId(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm"
            required
          >
            <option value="">Select Member...</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.username ? `@${m.username}` : m.name} ({m.name})
              </option>
            ))}
          </select>

          <select
            value={adjDirection}
            onChange={(e) =>
              setAdjDirection(e.target.value as 'credit' | 'debit')
            }
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm"
          >
            <option value="credit">+ Add Balance (Credit)</option>
            <option value="debit">- Deduct Balance (Debit)</option>
          </select>

          <input
            type="number"
            min={1}
            value={adjAmount}
            onChange={(e) => setAdjAmount(e.target.value)}
            placeholder="Amount ₹ INR"
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono"
            required
          />

          <input
            type="text"
            maxLength={300}
            value={adjNote}
            onChange={(e) => setAdjNote(e.target.value)}
            placeholder="Optional note"
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={adjusting || !adjMemberId}
          className="min-h-[40px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold"
        >
          {adjusting ? 'Updating...' : 'Apply Wallet Adjustment'}
        </button>
      </form>

      {/* Requests & Ledger Queue */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-slate-900">
            Deposit, Withdraw &amp; Referral Requests
          </h2>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'pending', label: `Pending (${stats.pendingCount})` },
                { id: 'all', label: `All (${transactions.length})` },
                { id: 'deposit', label: 'Deposits' },
                { id: 'withdraw', label: 'Withdraws' },
                { id: 'referral', label: 'Referrals' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  filter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            No transactions in this filter right now.
          </p>
        ) : (
          <div className="space-y-3">
            {filtered.map((tx) => {
              const isPending = tx.status === 'Pending';
              const isBusy = busyId === tx.id;
              return (
                <div
                  key={tx.id}
                  className="rounded-xl border border-slate-200 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {tx.type === 'deposit' ? (
                          <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : tx.type === 'withdraw' ? (
                          <ArrowUpRight className="w-4 h-4 text-amber-600 shrink-0" />
                        ) : (
                          <Gift className="w-4 h-4 text-violet-600 shrink-0" />
                        )}
                        <span className="font-display font-bold text-sm text-slate-900 capitalize">
                          {tx.type.replace('_', ' ')}
                        </span>
                        <span className="text-xs font-mono text-slate-500">
                          {tx.id}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                            tx.status === 'Approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : tx.status === 'Rejected'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {tx.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 mt-1">
                        <strong>{tx.userName}</strong>
                        {tx.username ? ` (@${tx.username})` : ''}
                        {tx.userContact ? ` · ${tx.userContact}` : ''}
                      </p>
                      <p className="text-xs font-mono text-slate-600 mt-0.5 break-all">
                        {tx.method}
                        {tx.accountName ? ` · ${tx.accountName}` : ''}
                        {tx.reference ? ` · Ref: ${tx.reference}` : ''}
                        {tx.amountUsdt ? ` · ~$${tx.amountUsdt} USDT` : ''}
                        {tx.method === 'NayaPay'
                          ? ` · Rs ${Math.round(tx.amountInr * inrRate).toLocaleString('en-PK')} PKR`
                          : ''}
                      </p>
                      {tx.note && (
                        <p className="text-xs text-slate-500 mt-0.5">{tx.note}</p>
                      )}
                      {tx.paymentScreenshotUrl && (
                        <div className="mt-2">
                          <PaymentScreenshotThumbButton
                            imageUrl={tx.paymentScreenshotUrl}
                            label="View Payment Screenshot"
                            onClick={() =>
                              setScreenshotTarget({
                                title: `Deposit ${tx.id}`,
                                subtitle: `${tx.userName}${tx.username ? ` (@${tx.username})` : ''} · ${tx.method}`,
                                imageUrl: tx.paymentScreenshotUrl!,
                                amountLabel: `₹${tx.amountInr.toLocaleString('en-IN')} INR${
                                  tx.method === 'NayaPay'
                                    ? ` (Rs ${Math.round(tx.amountInr * inrRate).toLocaleString('en-PK')} PKR)`
                                    : ''
                                }`,
                                referenceLabel: tx.reference
                                  ? `Ref: ${tx.reference}`
                                  : undefined,
                                statusLabel: tx.status,
                                approveLabel: 'Approve Deposit',
                                onApprove: isPending
                                  ? () => handleProcessTx(tx, 'Approved')
                                  : undefined,
                              })
                            }
                          />
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p
                        className={`font-display font-extrabold text-lg ${
                          tx.direction === 'credit'
                            ? 'text-emerald-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {tx.direction === 'credit' ? '+' : '-'}₹
                        {tx.amountInr.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(tx.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {isPending && (
                    <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={noteById[tx.id] || ''}
                        onChange={(e) =>
                          setNoteById((prev) => ({
                            ...prev,
                            [tx.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional admin remark (e.g. Sent via PhonePe)"
                        className="flex-1 min-h-[38px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleProcessTx(tx, 'Approved')}
                        className="min-h-[38px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isBusy ? '...' : 'Approve'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleProcessTx(tx, 'Rejected')}
                        className="min-h-[38px] px-4 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-50 text-red-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <PaymentScreenshotLightbox
        target={screenshotTarget}
        onClose={() => setScreenshotTarget(null)}
      />
    </div>
  );
}
