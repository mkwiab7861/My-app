import { FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Gift,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import {
  DepositGateClaim,
  Product,
  UserProfile,
} from '../types/store';
import {
  DepositGateServerConfig,
  fetchClaimByIdFromCloud,
  fetchDepositGateServerConfig,
  resolveProductGateConfig,
  submitDepositGateClaim,
} from '../services/depositGateStore';
import { PaymentScreenshotUploader } from './PaymentScreenshotProof';

interface DepositGateModalProps {
  product: Product;
  user: UserProfile | null;
  guestId: string;
  existingClaim?: DepositGateClaim | null;
  onClaimUpdated: (claim: DepositGateClaim) => void;
  onOpenProduct: (product: Product) => void;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

export function DepositGateModal({
  product,
  user,
  guestId,
  existingClaim,
  onClaimUpdated,
  onOpenProduct,
  onClose,
  onNotify,
}: DepositGateModalProps) {
  const gate = resolveProductGateConfig(product);
  const [serverConfig, setServerConfig] = useState<DepositGateServerConfig | null>(null);
  const [claim, setClaim] = useState<DepositGateClaim | null>(existingClaim || null);
  const [step, setStep] = useState<'register' | 'verify' | 'status'>(() => {
    if (existingClaim) return 'status';
    return 'register';
  });

  const [platformUid, setPlatformUid] = useState(existingClaim?.platformUid || '');
  const [claimedDeposit, setClaimedDeposit] = useState(
    String(existingClaim?.claimedDepositAmount || gate.requiredDepositAmount)
  );
  const [transactionRef, setTransactionRef] = useState(
    existingClaim?.transactionRef || ''
  );
  const [screenshotUrl, setScreenshotUrl] = useState(
    existingClaim?.screenshotUrl || ''
  );
  const [emailOrPhone, setEmailOrPhone] = useState(
    existingClaim?.userEmailOrPhone || user?.email || user?.contact || ''
  );

  const [copiedCode, setCopiedCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [disclaimer, setDisclaimer] = useState('');

  useEffect(() => {
    setClaim(existingClaim || null);
    if (existingClaim && step === 'register') {
      setStep('status');
    }
  }, [existingClaim]);

  useEffect(() => {
    let active = true;
    void fetchDepositGateServerConfig().then((cfg) => {
      if (active && cfg) setServerConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCopyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(gate.inviteCode);
    } catch {
      // fallback silently
    }
    setCopiedCode(true);
    onNotify?.(`Invite code ${gate.inviteCode} copied!`);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleRefreshStatus = async () => {
    if (!claim) return;
    setRefreshing(true);
    setErrorMsg('');
    try {
      const fresh = await fetchClaimByIdFromCloud(claim.id);
      if (fresh) {
        setClaim(fresh);
        onClaimUpdated(fresh);
        if (fresh.status === 'VERIFIED') {
          onNotify?.('Verification approved! Product unlocked.');
        } else if (fresh.status === 'REJECTED') {
          onNotify?.('Claim was rejected. You can fix details and re-submit.');
        } else {
          onNotify?.('Still awaiting verification from admin.');
        }
      }
    } catch {
      setErrorMsg('Could not refresh status right now. Please try again.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const numericDeposit = Number(claimedDeposit);
    if (platformUid.trim().length < 2) {
      setErrorMsg(
        'Enter your Platform User ID / UID. · براہ کرم اپنا پلیٹ فارم یوزر آئی ڈی / UID درج کریں۔'
      );
      return;
    }
    if (!Number.isFinite(numericDeposit) || numericDeposit < gate.requiredDepositAmount) {
      setErrorMsg(
        `Minimum deposit required is ${gate.requiredDepositAmount.toLocaleString('en-US')}. · کم از کم ڈپازٹ ${gate.requiredDepositAmount.toLocaleString('en-US')} ہونا ضروری ہے۔`
      );
      return;
    }
    if (emailOrPhone.trim().length < 3) {
      setErrorMsg(
        'Enter your store email, WhatsApp, or Telegram contact. · اپنا ای میل یا فون/ٹیلی گرام رابطہ درج کریں۔'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitDepositGateClaim({
        product,
        user,
        guestId,
        platformUid: platformUid.trim(),
        claimedDepositAmount: numericDeposit,
        transactionRef: transactionRef.trim(),
        screenshotUrl: screenshotUrl || undefined,
        userEmailOrPhone: emailOrPhone.trim(),
        existingClaim: claim?.status === 'REJECTED' ? claim : null,
      });
      setClaim(res.claim);
      onClaimUpdated(res.claim);
      setDisclaimer(res.disclaimer || '');
      setStep('status');
      onNotify?.(
        res.claim.status === 'VERIFIED'
          ? 'Verified! Product unlocked.'
          : 'Verification request submitted (Pending Verification).'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not submit verification request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeStepNumber =
    step === 'register' ? 1 : step === 'verify' ? 2 : 3;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Unlock ${product.title} via Invite Deposit`}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[94vh] bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-slate-950 via-teal-950 to-slate-950 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base leading-tight truncate">
                Invite &amp; Deposit Unlock
              </h2>
              <p className="text-[11px] text-cyan-100/85 truncate mt-0.5">
                {product.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Step Progress Bar (English + Urdu) */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-3 gap-2 shrink-0">
          {[
            { num: 1, en: 'Register', ur: 'رجسٹر کریں', target: 'register' as const },
            {
              num: 2,
              en: `${gate.requiredDepositAmount >= 1000 ? `${Math.round(gate.requiredDepositAmount / 100) / 10}K` : gate.requiredDepositAmount} Deposit`,
              ur: 'ڈپازٹ تصدیق',
              target: 'verify' as const,
            },
            { num: 3, en: 'Verify & Open', ur: 'پروڈکٹ کھولیں', target: 'status' as const },
          ].map((item) => {
            const active = activeStepNumber === item.num;
            const done = activeStepNumber > item.num;
            const disabled = item.target === 'status' && !claim;
            return (
              <button
                key={item.num}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (!disabled) setStep(item.target);
                }}
                className={`rounded-xl px-2 py-2 text-center border transition-all disabled:opacity-50 ${
                  active
                    ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                    : done
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-center gap-1 text-[11px] font-bold">
                  {done ? (
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                  ) : (
                    <span>{item.num}.</span>
                  )}
                  <span className="truncate">{item.en}</span>
                </div>
                <p
                  className={`text-[10px] mt-0.5 truncate ${
                    active ? 'text-teal-50' : 'text-slate-500'
                  }`}
                >
                  {item.ur}
                </p>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {/* STEP 1: Register & Complete Deposit */}
          {step === 'register' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-amber-800">
                    Step 1 · Register &amp; {gate.requiredDepositAmount.toLocaleString('en-US')} Deposit
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white border border-amber-300 text-[11px] font-mono font-bold text-amber-900">
                    {gate.inviteCode}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                  Register on FutureWorldGM using our official invite link and complete a minimum deposit of{' '}
                  <strong>{gate.requiredDepositAmount.toLocaleString('en-US')}</strong> to qualify for this product unlock.
                </p>
                <p className="text-xs text-slate-700 leading-relaxed border-t border-amber-200/70 pt-2">
                  ہمارے انوائٹ لنک سے رجسٹر کریں اور کم از کم{' '}
                  <strong>{gate.requiredDepositAmount.toLocaleString('en-US')}</strong> ڈپازٹ مکمل کریں۔ اس کے بعد اگلے اسٹیپ میں اپنی UID اور ڈپازٹ پروف جمع کروائیں۔
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Invite Code · انوائٹ کوڈ
                  </p>
                  <p className="font-mono font-bold text-sm text-slate-900 truncate">
                    {gate.inviteCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteCode()}
                  className="min-h-[38px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                </button>
              </div>

              <a
                href={gate.inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                <span>Open Registration Link (New Tab)</span>
              </a>

              <div className="rounded-xl bg-slate-900 text-slate-200 p-3 flex items-start gap-2.5 text-[11px] leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                <p>
                  <strong>Security Notice:</strong> Product unlocks strictly after server/admin verifies invite code{' '}
                  <span className="font-mono text-amber-300">{gate.inviteCode}</span> and deposit ≥{' '}
                  <span className="font-mono text-emerald-300">
                    {gate.requiredDepositAmount.toLocaleString('en-US')}
                  </span>
                  . URL tricks or browser edits cannot unlock access.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setStep('verify')}
                className="w-full min-h-[46px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <span>I Registered &amp; Deposited · Submit Proof</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          )}

          {/* STEP 2: Submit Verification Proof */}
          {step === 'verify' && (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {serverConfig && !serverConfig.externalApiConfigured && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 flex items-start gap-2 text-[11px] text-sky-900 leading-snug">
                  <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <p>
                    <strong>Manual / Webhook Verification Mode:</strong> Automated third-party API sync is not connected, so your submission will stay{' '}
                    <strong>PENDING_VERIFICATION</strong> until admin confirms your invite ({gate.inviteCode}) and deposit ≥{' '}
                    {gate.requiredDepositAmount.toLocaleString('en-US')}.
                  </p>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-800 block mb-1">
                  Platform User ID / UID * · پلیٹ فارم یوزر آئی ڈی
                </label>
                <input
                  type="text"
                  required
                  value={platformUid}
                  onChange={(e) => setPlatformUid(e.target.value)}
                  placeholder="e.g., 12345678"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 focus:border-teal-600 focus:outline-none text-sm font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">
                    Deposit Amount * · ڈپازٹ رقم
                  </label>
                  <input
                    type="number"
                    required
                    min={gate.requiredDepositAmount}
                    step="1"
                    value={claimedDeposit}
                    onChange={(e) => setClaimedDeposit(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 focus:border-teal-600 focus:outline-none text-sm font-mono tabular-nums"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Minimum required: {gate.requiredDepositAmount.toLocaleString('en-US')}
                  </p>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">
                    Transaction Ref / UTR (Optional)
                  </label>
                  <input
                    type="text"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="Order / TX / UTR ID"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 focus:border-teal-600 focus:outline-none text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-800 block mb-1">
                  Store Email / Phone / Telegram * · رابطہ
                </label>
                <input
                  type="text"
                  required
                  value={emailOrPhone}
                  onChange={(e) => setEmailOrPhone(e.target.value)}
                  placeholder="name@email.com or +92 / +91 / @username"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 focus:border-teal-600 focus:outline-none text-sm"
                />
              </div>

              <div>
                <PaymentScreenshotUploader
                  value={screenshotUrl}
                  onChange={setScreenshotUrl}
                  label="Deposit Screenshot (Optional · اسکرین شاٹ)"
                  helperText="Upload your FutureWorldGM deposit proof screenshot so admin can verify your invite & deposit faster."
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 flex items-start gap-2 text-xs text-red-700 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStep('register')}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {claim?.status === 'REJECTED'
                          ? 'Re-submit Verification'
                          : 'Submit for Verification'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Verification State Machine */}
          {step === 'status' && claim && (
            <div className="space-y-4">
              {claim.status === 'PENDING_VERIFICATION' && (
                <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 text-center space-y-2.5">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center">
                    <Clock className="w-6 h-6" />
                  </div>
                  <h3 className="font-display font-extrabold text-base text-amber-900">
                    PENDING_VERIFICATION
                  </h3>
                  <p className="text-xs sm:text-sm text-amber-900/90 leading-relaxed">
                    Your deposit proof has been received. <strong>Product is still locked</strong> until the admin or verified webhook confirms invite code{' '}
                    <span className="font-mono font-bold">{claim.inviteCode}</span> and deposit ≥{' '}
                    <span className="font-mono font-bold">
                      {claim.requiredDepositAmount.toLocaleString('en-US')}
                    </span>
                    .
                  </p>
                  <p className="text-xs text-amber-900/80">
                    آپ کی درخواست تصدیق کے انتظار میں ہے۔ تصدیق مکمل ہونے پر یہ پروڈکٹ خود بخود ان لاک ہو جائے گا۔
                  </p>
                </div>
              )}

              {claim.status === 'VERIFIED' && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-300 p-4 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-100 border border-emerald-300 text-emerald-700 flex items-center justify-center">
                    <Unlock className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-display font-extrabold text-base text-emerald-900">
                      VERIFIED · Product Unlocked!
                    </h3>
                    <p className="text-xs sm:text-sm text-emerald-800 mt-1">
                      مبارک ہو! آپ کا انوائٹ اور ڈپازٹ تصدیق ہو گیا ہے۔ اب آپ اس پروڈکٹ کو کھول سکتے ہیں۔
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    {claim.unlockedDownloadUrl && (
                      <a
                        href={claim.unlockedDownloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
                      >
                        <ExternalLink className="w-4 h-4 shrink-0" />
                        <span>Open / Access Unlocked File</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onOpenProduct(product);
                        onClose();
                      }}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <Unlock className="w-4 h-4 shrink-0 text-emerald-300" />
                      <span>Open Product Page</span>
                    </button>
                  </div>
                </div>
              )}

              {claim.status === 'REJECTED' && (
                <div className="rounded-2xl bg-rose-50 border border-rose-300 p-4 text-center space-y-2.5">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-100 border border-rose-300 text-rose-700 flex items-center justify-center">
                    <XCircle className="w-6 h-6" />
                  </div>
                  <h3 className="font-display font-extrabold text-base text-rose-900">
                    REJECTED · Verification Declined
                  </h3>
                  <p className="text-xs sm:text-sm text-rose-800 bg-white border border-rose-200 rounded-xl px-3 py-2">
                    <strong>Reason:</strong>{' '}
                    {claim.rejectionReason || 'Deposit or invite code could not be matched.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep('verify')}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4 shrink-0" />
                    <span>Fix Details &amp; Re-submit · دوبارہ جمع کروائیں</span>
                  </button>
                </div>
              )}

              {/* Claim Summary */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5 font-mono">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Claim ID</span>
                  <span className="text-slate-900 font-bold">{claim.id}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Invite Code</span>
                  <span className="text-slate-900 font-semibold">{claim.inviteCode}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Platform UID</span>
                  <span className="text-slate-900 font-semibold">{claim.platformUid}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Claimed Deposit</span>
                  <span className="text-emerald-700 font-bold">
                    {claim.claimedDepositAmount.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Attempt</span>
                  <span className="text-slate-700">#{claim.attemptCount}</span>
                </div>
                {claim.transactionRef && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">TX Ref</span>
                    <span className="text-slate-700 truncate max-w-[180px]">
                      {claim.transactionRef}
                    </span>
                  </div>
                )}
              </div>

              {disclaimer && claim.status === 'PENDING_VERIFICATION' && (
                <div className="rounded-xl bg-slate-100 border border-slate-200 p-3 flex items-start gap-2 text-[11px] text-slate-600 leading-snug">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
                  <span>{disclaimer}</span>
                </div>
              )}

              {errorMsg && (
                <p className="text-xs font-semibold text-red-600">{errorMsg}</p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => void handleRefreshStatus()}
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>Check Latest Status</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
