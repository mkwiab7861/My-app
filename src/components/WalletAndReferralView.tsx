import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Download,
  Gift,
  IndianRupee,
  Share2,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { DEFAULT_PHONEPE_QR_PATH } from '../data/defaultStore';
import {
  convertInrToPkr,
  convertPkrToUsdt,
  DEFAULT_PKR_PER_INR,
  Order,
  PaymentSettings,
  ReferralRecord,
  ReferralSettings,
  UserProfile,
  WalletSummary,
  WalletTransaction,
} from '../types/store';
import {
  ensureReferralCodeForUser,
  ensureWalletSummaryInitialized,
  resolvePublicSiteBaseUrl,
  submitDepositRequest,
  submitWithdrawRequest,
} from '../services/walletStore';
import { PaymentQrBox } from './PaymentQrBox';
import {
  PaymentScreenshotLightbox,
  PaymentScreenshotThumbButton,
  PaymentScreenshotUploader,
  ScreenshotLightboxTarget,
} from './PaymentScreenshotProof';

interface WalletAndReferralViewProps {
  user: UserProfile | null;
  walletSummary: WalletSummary;
  transactions: WalletTransaction[];
  myReferrals: ReferralRecord[];
  userOrders?: Order[];
  referralSettings: ReferralSettings;
  paymentSettings: PaymentSettings;
  onBackToCatalog: () => void;
  onOpenAuth: () => void;
  onOpenOrders?: () => void;
  onCopyText: (text: string, label: string) => void;
  onNotify: (msg: string) => void;
}

type WalletTab = 'refer' | 'deposit' | 'withdraw';

export function WalletAndReferralView({
  user,
  walletSummary,
  transactions,
  myReferrals,
  userOrders = [],
  referralSettings,
  paymentSettings,
  onBackToCatalog,
  onOpenAuth,
  onOpenOrders,
  onCopyText,
  onNotify,
}: WalletAndReferralViewProps) {
  const [activeTab, setActiveTab] = useState<WalletTab>('refer');
  const [refCode, setRefCode] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Deposit form
  const [depositMethod, setDepositMethod] = useState<'NayaPay' | 'PhonePe' | 'USDT'>('PhonePe');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositRef, setDepositRef] = useState('');
  const [depositScreenshotUrl, setDepositScreenshotUrl] = useState('');
  const [depositing, setDepositing] = useState(false);
  const [lightboxTarget, setLightboxTarget] =
    useState<ScreenshotLightboxTarget | null>(null);

  // Withdraw form
  const [withdrawMethod, setWithdrawMethod] = useState<'NayaPay' | 'UPI' | 'PhonePe' | 'USDT'>('UPI');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawAccountName, setWithdrawAccountName] = useState('');
  const [withdrawRef, setWithdrawRef] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  useEffect(() => {
    if (!user) {
      setRefCode('');
      return;
    }
    let active = true;
    void ensureWalletSummaryInitialized(user.id);
    ensureReferralCodeForUser(user)
      .then((code) => {
        if (active) setRefCode(code);
      })
      .catch(() => {
        if (active && user.username) setRefCode(user.username);
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.username, user?.name]);

  useEffect(() => {
    if (user?.name && !withdrawAccountName) {
      setWithdrawAccountName(user.name);
    }
  }, [user?.name, withdrawAccountName]);

  const pendingWithdrawSum = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'withdraw' && t.status === 'Pending')
        .reduce((sum, t) => sum + t.amountInr, 0),
    [transactions]
  );

  const availableToWithdraw = Math.max(
    0,
    Math.round((walletSummary.balanceInr - pendingWithdrawSum) * 100) / 100
  );

  const activeUid = user?.id || '';
  const effectiveRefCode = activeUid || refCode;

  const referralLink = useMemo(() => {
    if (!effectiveRefCode) return '';
    const base = resolvePublicSiteBaseUrl(referralSettings.publicSiteUrl);
    return `${base}/?ref=${encodeURIComponent(effectiveRefCode)}`;
  }, [effectiveRefCode, referralSettings.publicSiteUrl]);

  const inrRate =
    typeof paymentSettings.pkrPerInrRate === 'number' &&
    paymentSettings.pkrPerInrRate > 0
      ? paymentSettings.pkrPerInrRate
      : DEFAULT_PKR_PER_INR;

  const depositNum = Number(depositAmount) || 0;
  const depositApproxPkr =
    depositNum > 0 ? convertInrToPkr(depositNum, inrRate) : 0;
  const depositApproxUsdt =
    depositNum > 0
      ? convertPkrToUsdt(depositNum * inrRate, paymentSettings.pkrPerUsdtRate)
      : 0;
  const withdrawNum = Number(withdrawAmount) || 0;
  const withdrawApproxPkr =
    withdrawNum > 0 ? convertInrToPkr(withdrawNum, inrRate) : 0;

  const handleCopy = (value: string, key: string, label: string) => {
    onCopyText(value, label);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const handleDepositSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amt = Math.round(Number(depositAmount) || 0);
    if (amt < referralSettings.minDepositInr) {
      onNotify(
        `Minimum deposit is ₹${referralSettings.minDepositInr.toLocaleString('en-IN')} INR.`
      );
      return;
    }
    if (!depositRef.trim()) {
      onNotify('Please enter your UTR / Transaction ID.');
      return;
    }
    setDepositing(true);
    try {
      const txId = await submitDepositRequest({
        user,
        amountInr: amt,
        amountUsdt: depositMethod === 'USDT' ? depositApproxUsdt : undefined,
        method: depositMethod,
        reference: depositRef.trim(),
        paymentScreenshotUrl: depositScreenshotUrl || undefined,
      });
      setDepositAmount('');
      setDepositRef('');
      setDepositScreenshotUrl('');
      onNotify(`Deposit request ${txId} submitted for verification!`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not submit deposit request.'
      );
    } finally {
      setDepositing(false);
    }
  };

  const handleWithdrawSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amt = Math.round(Number(withdrawAmount) || 0);
    if (amt < referralSettings.minWithdrawInr) {
      onNotify(
        `Minimum withdrawal is ₹${referralSettings.minWithdrawInr.toLocaleString('en-IN')} INR.`
      );
      return;
    }
    if (amt > availableToWithdraw) {
      onNotify(
        `Insufficient available balance (Available: ₹${availableToWithdraw.toLocaleString('en-IN')}).`
      );
      return;
    }
    if (!withdrawAccountName.trim() || !withdrawRef.trim()) {
      onNotify('Please enter your payout account name and UPI / wallet details.');
      return;
    }
    setWithdrawing(true);
    try {
      const txId = await submitWithdrawRequest({
        user,
        amountInr: amt,
        method: withdrawMethod,
        accountName: withdrawAccountName.trim(),
        reference: withdrawRef.trim(),
      });
      setWithdrawAmount('');
      setWithdrawRef('');
      onNotify(`Withdrawal request ${txId} submitted!`);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Could not submit withdrawal request.'
      );
    } finally {
      setWithdrawing(false);
    }
  };

  const referralTxs = useMemo(
    () => transactions.filter((t) => t.type === 'referral_commission'),
    [transactions]
  );

  const referralTeamTotals = useMemo(
    () =>
      myReferrals.reduce(
        (acc, r) => {
          acc.orders += r.ordersCount;
          acc.purchasing += r.totalOrderInr;
          acc.profit += r.totalCommissionInr;
          return acc;
        },
        { orders: 0, purchasing: 0, profit: 0 }
      ),
    [myReferrals]
  );

  const rewardEnabled = referralSettings.rewardEnabled !== false;
  const requiredInvites = Math.max(1, referralSettings.rewardRequiredInvites || 5);
  const requiredBuyers = Math.max(1, referralSettings.rewardRequiredBuyers || 2);

  const challengeStats = useMemo(() => {
    const invitedCount = myReferrals.length;
    const paidBuyers = myReferrals.filter((r) => r.ordersCount > 0);
    const boughtTitles = Array.from(
      new Set(
        paidBuyers
          .map((r) => r.lastProductTitle?.trim())
          .filter((t): t is string => Boolean(t))
      )
    );
    const invitesPct = Math.min(
      100,
      Math.round((invitedCount / requiredInvites) * 100)
    );
    const buyersPct = Math.min(
      100,
      Math.round((paidBuyers.length / requiredBuyers) * 100)
    );
    const unlockedOrders = userOrders.filter((o) =>
      o.transactionId?.startsWith('REF-REWARD-')
    );
    const nextGoalMet =
      invitedCount >= requiredInvites &&
      paidBuyers.length >= requiredBuyers;
    return {
      invitedCount,
      paidBuyersCount: paidBuyers.length,
      boughtTitles,
      invitesPct,
      buyersPct,
      unlockedOrders,
      nextGoalMet,
    };
  }, [myReferrals, requiredInvites, requiredBuyers, userOrders]);

  const shareText = referralLink
    ? rewardEnabled
      ? `Join Expert Store! Use my link to get verified predictors & tools — ${referralLink}`
      : `Check out Expert Store for digital tools, APKs & guides! Buy using my link: ${referralLink}`
    : '';

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      <button
        type="button"
        onClick={onBackToCatalog}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5 rounded-xl px-2 -ml-2 hover:bg-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Catalog</span>
      </button>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900">
            Wallet &amp; Refer &amp; Earn
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Share your link to earn{' '}
            <strong className="text-emerald-700">
              {referralSettings.commissionPercent}% commission
            </strong>
            , deposit funds, and withdraw directly to UPI or USDT.
          </p>
        </div>
      </div>

      {!user ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
            <Gift className="w-6 h-6" />
          </div>
          <h2 className="font-display font-bold text-xl text-slate-900">
            Sign in to Activate Your Wallet &amp; Referral Link
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Create a free member account to get your unique referral link, earn{' '}
            <strong>{referralSettings.commissionPercent}%</strong> on every
            verified purchase, deposit INR/USDT, and withdraw anytime.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-2 min-h-[46px] px-6 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold"
          >
            Create Account / Sign In
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Balance Summary Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-emerald-600 text-white rounded-2xl p-4 shadow-xs col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-emerald-100">
                  Wallet Balance
                </span>
                <Wallet className="w-4 h-4 text-emerald-200" />
              </div>
              <p className="mt-1.5 font-display font-extrabold text-2xl tabular-nums">
                ₹{walletSummary.balanceInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] font-mono text-emerald-100/90 tabular-nums">
                ≈ Rs {convertInrToPkr(walletSummary.balanceInr, inrRate).toLocaleString('en-PK')} PKR
              </p>
              {pendingWithdrawSum > 0 && (
                <p className="mt-0.5 text-[11px] text-emerald-100 tabular-nums">
                  ₹{pendingWithdrawSum.toLocaleString('en-IN')} pending payout
                </p>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Referral Earned</span>
                <Gift className="w-4 h-4 text-violet-600" />
              </div>
              <p className="mt-1.5 font-display font-bold text-xl text-violet-700 tabular-nums">
                ₹{walletSummary.totalReferralEarnedInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                ≈ Rs {convertInrToPkr(walletSummary.totalReferralEarnedInr, inrRate).toLocaleString('en-PK')} PKR
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                {walletSummary.referralCount} verified orders
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Total Deposited</span>
                <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="mt-1.5 font-display font-bold text-xl text-slate-900 tabular-nums">
                ₹{walletSummary.totalDepositedInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                ≈ Rs {convertInrToPkr(walletSummary.totalDepositedInr, inrRate).toLocaleString('en-PK')} PKR
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Min ₹{referralSettings.minDepositInr}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Total Withdrawn</span>
                <ArrowUpRight className="w-4 h-4 text-amber-600" />
              </div>
              <p className="mt-1.5 font-display font-bold text-xl text-slate-900 tabular-nums">
                ₹{walletSummary.totalWithdrawnInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                ≈ Rs {convertInrToPkr(walletSummary.totalWithdrawnInr, inrRate).toLocaleString('en-PK')} PKR
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Min ₹{referralSettings.minWithdrawInr}
              </p>
            </div>
          </div>

          {/* Tab Switcher */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/70">
            {(
              [
                { id: 'refer', label: 'Refer & Earn', icon: Gift },
                { id: 'deposit', label: 'Deposit', icon: ArrowDownLeft },
                { id: 'withdraw', label: 'Withdraw', icon: ArrowUpRight },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB: REFER & EARN */}
          {activeTab === 'refer' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
              {!referralSettings.enabled && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800">
                  The referral bonus program is currently paused by the store admin.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">
                    Your Commission Rate
                  </span>
                  <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tabular-nums mt-0.5">
                    {referralSettings.commissionPercent}%{' '}
                    <span className="text-base font-semibold text-slate-500">
                      per verified order
                    </span>
                  </h2>
                </div>
                <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-violet-50 border border-violet-200 text-xs font-semibold text-violet-800">
                  <Users className="w-4 h-4" />
                  <span>
                    {Math.max(myReferrals.length, walletSummary.referralCount)} Invited
                  </span>
                </div>
              </div>

              {user.referredByCode && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-xs text-slate-600">
                  Joined under referral{' '}
                  <strong className="font-mono text-slate-900">
                    @{user.referredByCode}
                  </strong>
                </div>
              )}

              {rewardEnabled && (
                <div className="relative overflow-hidden rounded-2xl border border-amber-400/40 bg-gradient-to-br from-slate-950 via-slate-900 to-cyan-950 p-4 sm:p-5 text-white shadow-lg">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                        <Trophy className="w-3.5 h-3.5" />
                        <span>Auto Free Predictor Challenge</span>
                      </span>
                      <h3 className="font-display font-extrabold text-lg sm:text-xl leading-snug text-white">
                        Invite {requiredInvites} Friends · {requiredBuyers} Buy{' '}
                        <span className="text-amber-300">
                          → Get That Predictor FREE!
                        </span>
                      </h3>
                      <p className="text-xs text-slate-300 max-w-xl">
                        Share your link below. Once {requiredInvites} members join and{' '}
                        {requiredBuyers} of them purchase any predictor, that exact predictor unlocks automatically FREE in your{' '}
                        <strong className="text-cyan-300">My Orders</strong>.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-mono font-bold text-amber-300 shrink-0">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {challengeStats.unlockedOrders.length > 0
                          ? `${challengeStats.unlockedOrders.length} FREE Unlocked`
                          : '₹0 Auto Reward'}
                      </span>
                    </div>
                  </div>

                  {/* Two Live Progress Bars */}
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 font-medium">
                          1. Team Members Invited
                        </span>
                        <span className="font-mono font-bold text-cyan-300 tabular-nums">
                          {challengeStats.invitedCount} / {requiredInvites}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-teal-300 transition-all duration-500"
                          style={{ width: `${challengeStats.invitesPct}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {challengeStats.invitedCount >= requiredInvites
                          ? 'Invite goal completed!'
                          : `${requiredInvites - challengeStats.invitedCount} more signup${
                              requiredInvites - challengeStats.invitedCount === 1 ? '' : 's'
                            } needed`}
                      </p>
                    </div>

                    <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 font-medium">
                          2. Verified Predictor Buyers
                        </span>
                        <span className="font-mono font-bold text-amber-300 tabular-nums">
                          {challengeStats.paidBuyersCount} / {requiredBuyers}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
                          style={{ width: `${challengeStats.buyersPct}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {challengeStats.paidBuyersCount >= requiredBuyers
                          ? 'Buyer goal completed!'
                          : `${requiredBuyers - challengeStats.paidBuyersCount} more buyer${
                              requiredBuyers - challengeStats.paidBuyersCount === 1 ? '' : 's'
                            } needed`}
                      </p>
                    </div>
                  </div>

                  {challengeStats.boughtTitles.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-300">Predictor(s) bought by team:</span>
                      {challengeStats.boughtTitles.slice(0, 3).map((title) => (
                        <span
                          key={title}
                          className="px-2 py-0.5 rounded-lg bg-amber-400/20 border border-amber-300/30 text-amber-200 font-semibold"
                        >
                          {title}
                        </span>
                      ))}
                    </div>
                  )}

                  {challengeStats.unlockedOrders.length > 0 && (
                    <div className="mt-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 p-3 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-emerald-200 flex items-center gap-1.5">
                          <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                          <span>FREE Predictor Reward Unlocked!</span>
                        </p>
                        <p className="text-[11px] text-emerald-100/90 truncate">
                          {challengeStats.unlockedOrders
                            .map((o) => o.items[0]?.title)
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                      </div>
                      {onOpenOrders && (
                        <button
                          type="button"
                          onClick={onOpenOrders}
                          className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download FREE in My Orders</span>
                        </button>
                      )}
                    </div>
                  )}

                  {!challengeStats.unlockedOrders.length && challengeStats.nextGoalMet && (
                    <div className="mt-3 rounded-xl bg-cyan-500/15 border border-cyan-300/30 px-3 py-2 text-[11px] text-cyan-100">
                      Goal achieved! Your FREE predictor unlocks automatically when the buyer order is approved.
                    </div>
                  )}
                </div>
              )}

              {/* Dedicated Unlocked FREE Predictor Rewards Section */}
              {rewardEnabled && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
                      <Gift className="w-4 h-4 text-emerald-600" />
                      <span>
                        My FREE Unlocked Rewards ({challengeStats.unlockedOrders.length})
                      </span>
                    </h3>
                    <span className="text-[11px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                      {requiredInvites} Invites + {requiredBuyers} Buyers = FREE
                    </span>
                  </div>

                  {challengeStats.unlockedOrders.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3">
                      {challengeStats.unlockedOrders.map((rewardOrder) => {
                        const itemTitle =
                          rewardOrder.items[0]?.title || 'Free Predictor Reward';
                        return (
                          <div
                            key={rewardOrder.id}
                            className="rounded-2xl border-2 border-emerald-400 bg-gradient-to-r from-emerald-50 via-white to-teal-50 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold uppercase tracking-wide">
                                  <Check className="w-3 h-3" />
                                  You Got This FREE!
                                </span>
                                <span className="text-[11px] font-mono text-emerald-800 font-semibold">
                                  {rewardOrder.id}
                                </span>
                              </div>
                              <h4 className="font-display font-extrabold text-base text-slate-900 truncate">
                                {itemTitle}
                              </h4>
                              <p className="text-[11px] text-slate-600">
                                Automatically unlocked on{' '}
                                {new Date(rewardOrder.createdAt).toLocaleDateString()} · Price paid:{' '}
                                <strong className="text-emerald-700">₹0 FREE</strong>
                              </p>
                            </div>
                            {onOpenOrders && (
                              <button
                                type="button"
                                onClick={onOpenOrders}
                                className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-xs"
                              >
                                <Download className="w-4 h-4" />
                                <span>Download FREE Now</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-cyan-300 bg-cyan-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-900">
                          Your FREE Predictor Reward Will Appear Right Here
                        </p>
                        <p className="text-[11px] text-slate-600">
                          Remaining:{' '}
                          <strong className="text-cyan-800">
                            {Math.max(0, requiredInvites - challengeStats.invitedCount)} invite
                            {Math.max(0, requiredInvites - challengeStats.invitedCount) === 1 ? '' : 's'}
                          </strong>{' '}
                          &amp;{' '}
                          <strong className="text-amber-700">
                            {Math.max(0, requiredBuyers - challengeStats.paidBuyersCount)} paid buyer
                            {Math.max(0, requiredBuyers - challengeStats.paidBuyersCount) === 1 ? '' : 's'}
                          </strong>
                          . Unlocks automatically as soon as both goals complete!
                        </p>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-lg shrink-0 self-start sm:self-center">
                        Locked · ₹0 Auto
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Member UID / Referral Code Box */}
              <div className="rounded-xl bg-slate-950 text-white border border-cyan-500/30 p-3.5 sm:p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-300 block">
                      Your Member UID (Referral Code)
                    </span>
                    <p className="text-[11px] text-slate-300">
                      Share your UID or referral link — anyone who signs up with it appears in your team automatically.
                    </p>
                  </div>
                  {user.username && (
                    <span className="text-[11px] font-mono text-amber-300 bg-white/10 px-2 py-0.5 rounded-md">
                      @{user.username}
                    </span>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={activeUid}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Your Member UID"
                    className="flex-1 min-h-[42px] px-3 rounded-lg border border-white/15 bg-white/10 text-xs font-mono text-cyan-200"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(activeUid, 'uid', 'Your Member UID')}
                    className="min-h-[42px] px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {copiedKey === 'uid' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'uid' ? 'UID Copied' : 'Copy UID'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Your Personal Referral Link (Uses Your UID)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={referralLink || 'Generating your link...'}
                    className="flex-1 min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-mono text-slate-800"
                  />
                  <button
                    type="button"
                    disabled={!referralLink}
                    onClick={() =>
                      handleCopy(referralLink, 'reflink', 'Referral link')
                    }
                    className="min-h-[46px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0"
                  >
                    {copiedKey === 'reflink' ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span>{copiedKey === 'reflink' ? 'Copied' : 'Copy Link'}</span>
                  </button>
                </div>

                {referralLink && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share on WhatsApp</span>
                    </a>
                    <a
                      href={`https://t.me/share/url?url=${encodeURIComponent(
                        referralLink
                      )}&text=${encodeURIComponent(
                        'Check out Expert Store digital tools & guides!'
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share on Telegram</span>
                    </a>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                {[
                  {
                    step: '1',
                    title: 'Share Link',
                    desc: 'Send your unique referral link to friends or Telegram groups.',
                  },
                  {
                    step: '2',
                    title: 'Friend Purchases',
                    desc: 'They buy any paid product from Expert Store using your link.',
                  },
                  {
                    step: '3',
                    title: `Earn ${referralSettings.commissionPercent}% INR`,
                    desc: 'Once verified, your bonus lands straight in your wallet to withdraw.',
                  },
                ].map((s) => (
                  <div
                    key={s.step}
                    className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5"
                  >
                    <span className="w-6 h-6 rounded-full bg-violet-700 text-white text-xs font-bold inline-flex items-center justify-center">
                      {s.step}
                    </span>
                    <h3 className="mt-2 font-display font-semibold text-sm text-slate-900">
                      {s.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">{s.desc}</p>
                  </div>
                ))}
              </div>

              {referralSettings.note && (
                <p className="text-xs text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
                  {referralSettings.note}
                </p>
              )}

              {/* My Referred Members (Team Purchasing & Profit) */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-sm text-slate-900">
                      My Invited Members ({myReferrals.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Track everyone who joined with your link, their orders, purchasing amount, and your profit.
                    </p>
                  </div>
                  {myReferrals.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                        Orders: {referralTeamTotals.orders}
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-violet-50 text-violet-700 font-semibold">
                        Sales: ₹{referralTeamTotals.purchasing.toLocaleString('en-IN')}
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                        Profit: +₹{referralTeamTotals.profit.toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}
                </div>

                {myReferrals.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-center text-xs text-slate-500">
                    No one has joined using your link yet. Share your referral link above to start building your team!
                  </div>
                ) : (
                  <div className="overflow-x-auto -mx-5 px-5 sm:mx-0 sm:px-0">
                    <table className="w-full text-left border-collapse min-w-[460px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-mono uppercase text-slate-500">
                          <th className="py-2 pr-3">Member</th>
                          <th className="py-2 px-2 text-right">Orders Paid</th>
                          <th className="py-2 px-2 text-right">Purchasing</th>
                          <th className="py-2 pl-2 text-right">Your Profit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {myReferrals.map((rec) => (
                          <tr key={rec.referredUserId} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-semibold text-slate-900">
                                  {rec.referredName}
                                  {rec.referredUsername ? (
                                    <span className="ml-1.5 font-mono text-[11px] text-violet-700">
                                      @{rec.referredUsername}
                                    </span>
                                  ) : null}
                                </p>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    rec.ordersCount > 0
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {rec.ordersCount > 0 ? 'Purchased ✓' : 'Joined'}
                                </span>
                              </div>
                              <p className="text-[10px] font-mono text-slate-400">
                                UID: {rec.referredUserId.slice(0, 14)}… · Joined{' '}
                                {new Date(rec.joinedAt).toLocaleDateString()}
                              </p>
                              {rec.lastProductTitle && (
                                <p className="text-[11px] text-cyan-700 font-semibold truncate max-w-[220px]">
                                  Bought: {rec.lastProductTitle}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-800 tabular-nums">
                              {rec.ordersCount}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                              ₹{rec.totalOrderInr.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono font-bold text-emerald-700 tabular-nums">
                              +₹{rec.totalCommissionInr.toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {referralTxs.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <h3 className="font-display font-semibold text-sm text-slate-900">
                    Your Referral Earnings
                  </h3>
                  <div className="divide-y divide-slate-100">
                    {referralTxs.slice(0, 10).map((t) => (
                      <div
                        key={t.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {t.note || `Referral Bonus (${t.reference || t.id})`}
                          </p>
                          <p className="text-slate-500 font-mono">
                            {new Date(t.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-emerald-700 shrink-0 tabular-nums">
                          +₹{t.amountInr.toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: DEPOSIT */}
          {activeTab === 'deposit' && (
            <form
              onSubmit={handleDepositSubmit}
              className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Add Funds (Deposit)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Minimum deposit: ₹
                    {referralSettings.minDepositInr.toLocaleString('en-IN')} INR{' '}
                    <span className="text-[11px] font-mono text-slate-400">
                      (≈ Rs {convertInrToPkr(referralSettings.minDepositInr, inrRate).toLocaleString('en-PK')} PKR)
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'NayaPay', label: 'NayaPay (PKR)' },
                    { id: 'PhonePe', label: 'PhonePe (INR)' },
                    { id: 'USDT', label: 'USDT (World)' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setDepositMethod(m.id)}
                    className={`min-h-[46px] px-2 sm:px-3 rounded-xl border text-xs sm:text-sm font-semibold transition-all ${
                      depositMethod === m.id
                        ? 'border-violet-600 bg-violet-50 text-violet-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {depositMethod === 'NayaPay' ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                  <PaymentQrBox
                    customQrUrl={paymentSettings.nayapayQrUrl}
                    qrValue={paymentSettings.nayapayNumber || 'NayaPay'}
                    label="NayaPay · Deposit"
                    compact
                  />
                  <div className="flex-1 w-full space-y-2.5 min-w-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Account Name</span>
                      <span className="font-semibold text-slate-900">
                        {paymentSettings.nayapayTitle}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <div className="min-w-0">
                        <p className="text-slate-500">NayaPay Number</p>
                        <p className="font-mono font-semibold text-slate-900 break-all">
                          {paymentSettings.nayapayNumber}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            paymentSettings.nayapayNumber,
                            'depnayapay',
                            'NayaPay number'
                          )
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 shrink-0"
                      >
                        {copiedKey === 'depnayapay' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    {depositApproxPkr > 0 && (
                      <p className="text-xs font-mono font-bold text-violet-700">
                        Send exact: Rs {depositApproxPkr.toLocaleString('en-PK')} PKR
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 pt-1">
                      Send PKR via NayaPay (auto-calculated from INR), then enter your Transaction ID (TID) below.
                    </p>
                  </div>
                </div>
              ) : depositMethod === 'PhonePe' ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                  <PaymentQrBox
                    customQrUrl={
                      paymentSettings.phonepeQrUrl || DEFAULT_PHONEPE_QR_PATH
                    }
                    qrValue={
                      paymentSettings.phonepeUpiId || 'koderma72569440371@axl'
                    }
                    label="PhonePe · Deposit"
                    compact
                  />
                  <div className="flex-1 w-full space-y-2.5 min-w-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Account Name</span>
                      <span className="font-semibold text-slate-900">
                        {paymentSettings.phonepeTitle ||
                          'Basanti Devi (PhonePe UPI)'}
                      </span>
                    </div>
                    {paymentSettings.phonepeUpiId && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                        <div className="min-w-0">
                          <p className="text-slate-500">UPI ID</p>
                          <p className="font-mono font-semibold text-slate-900 break-all">
                            {paymentSettings.phonepeUpiId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              paymentSettings.phonepeUpiId || '',
                              'depupi',
                              'UPI ID'
                            )
                          }
                          className="min-h-[36px] px-3 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 shrink-0"
                        >
                          {copiedKey === 'depupi' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500 pt-1">
                      Pay via PhonePe / GPay / Paytm UPI, then submit your 12-digit UTR below.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                  <PaymentQrBox
                    customQrUrl={paymentSettings.usdtQrUrl}
                    qrValue={paymentSettings.usdtAddress}
                    label={`USDT (${paymentSettings.usdtNetwork})`}
                    compact
                  />
                  <div className="flex-1 w-full space-y-2.5 min-w-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Network</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {paymentSettings.usdtNetwork}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <div className="min-w-0">
                        <p className="text-slate-500">Wallet Address</p>
                        <p className="font-mono font-semibold text-slate-900 break-all">
                          {paymentSettings.usdtAddress}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            paymentSettings.usdtAddress,
                            'depusdt',
                            'USDT address'
                          )
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 shrink-0"
                      >
                        {copiedKey === 'depusdt' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    {depositApproxUsdt > 0 && (
                      <p className="text-xs font-mono font-semibold text-violet-700">
                        ≈ ${depositApproxUsdt.toFixed(2)} USDT
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Deposit Amount (INR ₹)
                  </label>
                  <div className="relative">
                    <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="number"
                      min={referralSettings.minDepositInr}
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      placeholder={`Min ₹${referralSettings.minDepositInr}`}
                      className="w-full min-h-[44px] pl-9 pr-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono tabular-nums"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {depositMethod === 'NayaPay'
                      ? 'NayaPay Transaction ID (TID)'
                      : depositMethod === 'PhonePe'
                      ? 'UTR / Reference ID'
                      : 'TxID / Transaction Hash'}
                  </label>
                  <input
                    type="text"
                    value={depositRef}
                    onChange={(e) => setDepositRef(e.target.value)}
                    placeholder={
                      depositMethod === 'NayaPay'
                        ? 'e.g. 84920194712'
                        : depositMethod === 'PhonePe'
                        ? 'e.g. 432198765432'
                        : 'e.g. 0x... or TRC20 TxID'
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                    required
                  />
                </div>
              </div>

              <PaymentScreenshotUploader
                value={depositScreenshotUrl}
                onChange={setDepositScreenshotUrl}
                label="Upload Payment Screenshot (Recommended)"
                helperText="Attach your NayaPay, PhonePe, or USDT payment screenshot so the admin can view & approve your deposit faster."
              />

              <button
                type="submit"
                disabled={depositing}
                className="w-full min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>
                  {depositing
                    ? 'Submitting Deposit...'
                    : 'Submit Deposit Request'}
                </span>
              </button>
              <p className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Admin verifies &amp; credits your wallet usually within 5–15 minutes.</span>
              </p>
            </form>
          )}

          {/* TAB: WITHDRAW */}
          {activeTab === 'withdraw' && (
            <form
              onSubmit={handleWithdrawSubmit}
              className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Withdraw Balance
                  </h2>
                  <p className="text-xs text-slate-500">
                    Minimum withdrawal: ₹
                    {referralSettings.minWithdrawInr.toLocaleString('en-IN')} INR{' '}
                    <span className="text-[11px] font-mono text-slate-400">
                      (≈ Rs {convertInrToPkr(referralSettings.minWithdrawInr, inrRate).toLocaleString('en-PK')} PKR)
                    </span>
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <span className="text-[11px] text-slate-500 block">
                    Available to Withdraw
                  </span>
                  <span className="font-display font-extrabold text-lg text-emerald-700 block leading-tight">
                    ₹{availableToWithdraw.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    ≈ Rs {convertInrToPkr(availableToWithdraw, inrRate).toLocaleString('en-PK')} PKR
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['NayaPay', 'UPI', 'PhonePe', 'USDT'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setWithdrawMethod(m)}
                    className={`min-h-[42px] px-3 rounded-xl border text-xs sm:text-sm font-semibold transition-all ${
                      withdrawMethod === m
                        ? 'border-violet-600 bg-violet-50 text-violet-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Withdraw Amount (INR ₹)
                  </label>
                  <div className="relative">
                    <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="number"
                      min={referralSettings.minWithdrawInr}
                      max={Math.max(referralSettings.minWithdrawInr, availableToWithdraw)}
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      placeholder={`Min ₹${referralSettings.minWithdrawInr}`}
                      className="w-full min-h-[44px] pl-9 pr-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono tabular-nums"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Account Holder Name
                  </label>
                  <input
                    type="text"
                    value={withdrawAccountName}
                    onChange={(e) => setWithdrawAccountName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {withdrawMethod === 'USDT'
                    ? 'USDT Wallet Address & Network (TRC20 / BEP20)'
                    : withdrawMethod === 'NayaPay'
                    ? 'NayaPay Account Number / Mobile'
                    : withdrawMethod === 'PhonePe'
                    ? 'PhonePe Number or UPI ID'
                    : 'Your UPI ID'}
                </label>
                <input
                  type="text"
                  value={withdrawRef}
                  onChange={(e) => setWithdrawRef(e.target.value)}
                  placeholder={
                    withdrawMethod === 'USDT'
                      ? 'e.g. T... (TRC20)'
                      : withdrawMethod === 'NayaPay'
                      ? 'e.g. 0300-1234567'
                      : 'e.g. name@ybl / 9876543210'
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                  required
                />
                {withdrawMethod === 'NayaPay' && withdrawApproxPkr > 0 && (
                  <p className="mt-1.5 text-xs font-mono font-semibold text-violet-700">
                    Estimated NayaPay payout: Rs {withdrawApproxPkr.toLocaleString('en-PK')} PKR
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  withdrawing ||
                  availableToWithdraw < referralSettings.minWithdrawInr
                }
                className="w-full min-h-[48px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>
                  {withdrawing
                    ? 'Submitting Request...'
                    : availableToWithdraw < referralSettings.minWithdrawInr
                    ? `Min ₹${referralSettings.minWithdrawInr} Required`
                    : 'Submit Withdrawal Request'}
                </span>
              </button>
            </form>
          )}

          {/* Transaction History */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-3">
            <h2 className="font-display font-semibold text-base text-slate-900">
              Wallet History ({transactions.length})
            </h2>

            {transactions.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No transactions yet. Share your referral link or add a deposit to get started.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {transactions.map((tx) => {
                  const isCredit = tx.direction === 'credit';
                  const badgeClass =
                    tx.status === 'Approved'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : tx.status === 'Rejected'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200';
                  const typeLabel =
                    tx.type === 'deposit'
                      ? 'Deposit'
                      : tx.type === 'withdraw'
                      ? 'Withdrawal'
                      : tx.type === 'referral_commission'
                      ? 'Referral Bonus'
                      : 'Admin Adjustment';
                  return (
                    <div
                      key={tx.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {typeLabel}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border inline-flex items-center gap-1 ${badgeClass}`}
                          >
                            {tx.status === 'Approved' ? (
                              <ShieldCheck className="w-3 h-3" />
                            ) : tx.status === 'Rejected' ? (
                              <XCircle className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>{tx.status}</span>
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                          {tx.method}
                          {tx.reference ? ` · ${tx.reference}` : ''} ·{' '}
                          {new Date(tx.createdAt).toLocaleDateString()}
                        </p>
                        {tx.note && (
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {tx.note}
                          </p>
                        )}
                        {tx.paymentScreenshotUrl && (
                          <div className="mt-2">
                            <PaymentScreenshotThumbButton
                              imageUrl={tx.paymentScreenshotUrl}
                              label="View Screenshot"
                              onClick={() =>
                                setLightboxTarget({
                                  title: `Deposit ${tx.id}`,
                                  subtitle: `${tx.method} · ${tx.status}`,
                                  imageUrl: tx.paymentScreenshotUrl!,
                                  amountLabel: `₹${tx.amountInr.toLocaleString('en-IN')} INR`,
                                  referenceLabel: tx.reference
                                    ? `Ref: ${tx.reference}`
                                    : undefined,
                                  statusLabel: tx.status,
                                })
                              }
                            />
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span
                          className={`font-mono font-bold text-sm block ${
                            tx.status === 'Rejected'
                              ? 'text-slate-400 line-through'
                              : isCredit
                              ? 'text-emerald-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {isCredit ? '+' : '-'}₹
                          {tx.amountInr.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 block">
                          ≈ Rs {convertInrToPkr(tx.amountInr, inrRate).toLocaleString('en-PK')} PKR
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <PaymentScreenshotLightbox
        target={lightboxTarget}
        onClose={() => setLightboxTarget(null)}
      />
    </section>
  );
}
