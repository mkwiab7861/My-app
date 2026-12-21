import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  IndianRupee,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { DEFAULT_PHONEPE_QR_PATH } from '../data/defaultStore';
import {
  convertPkrToInr,
  convertPkrToUsdt,
  DEFAULT_PKR_PER_INR,
  formatProductTypeLabel,
  OrderItem,
  PaymentMethod,
  PaymentSettings,
  UserProfile,
} from '../types/store';
import { loadCheckoutDraft, saveCheckoutDraft } from '../utils/storage';
import { PaymentQrBox } from './PaymentQrBox';
import { PaymentScreenshotUploader } from './PaymentScreenshotProof';

interface CheckoutViewProps {
  items: OrderItem[];
  paymentSettings: PaymentSettings;
  user: UserProfile | null;
  submitting: boolean;
  referral?: { code: string; referrerUserId: string; referrerName: string } | null;
  onBack: () => void;
  onOpenAuth: () => void;
  onCopyText: (text: string, label: string) => void;
  onSubmitOrder: (payload: {
    buyerName: string;
    buyerContact: string;
    buyerEmail?: string;
    paymentMethod: PaymentMethod;
    amountPaid: string;
    transactionId: string;
    paymentScreenshotUrl?: string;
    totalPkr: number;
    totalUsdt: number;
    items: OrderItem[];
    referredByCode?: string;
    referredByUserId?: string;
  }) => Promise<void>;
}

export function CheckoutView({
  items,
  paymentSettings,
  user,
  submitting,
  referral,
  onBack,
  onOpenAuth,
  onCopyText,
  onSubmitOrder,
}: CheckoutViewProps) {
  const totalPkr = items.reduce((s, i) => s + i.pricePkr * i.quantity, 0);
  const totalUsdt = items.reduce((s, i) => {
    const unitUsdt =
      i.priceUsdt > 0
        ? i.priceUsdt
        : convertPkrToUsdt(i.pricePkr, paymentSettings.pkrPerUsdtRate);
    return s + unitUsdt * i.quantity;
  }, 0);
  const pkrPerInrRate =
    typeof paymentSettings.pkrPerInrRate === 'number' &&
    paymentSettings.pkrPerInrRate > 0
      ? paymentSettings.pkrPerInrRate
      : DEFAULT_PKR_PER_INR;
  const totalInr = convertPkrToInr(totalPkr, pkrPerInrRate);

  const roundedTotalPkr = Math.round(totalPkr);
  const [initialDraft] = useState(() => loadCheckoutDraft());

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => {
    if (
      initialDraft.paymentMethod === 'NayaPay' ||
      initialDraft.paymentMethod === 'USDT' ||
      initialDraft.paymentMethod === 'PhonePe'
    ) {
      return initialDraft.paymentMethod;
    }
    return 'PhonePe';
  });
  const [buyerName, setBuyerName] = useState(
    () => initialDraft.buyerName || user?.name || ''
  );
  const [buyerContact, setBuyerContact] = useState(
    () => initialDraft.buyerContact || user?.contact || ''
  );
  const [buyerEmail, setBuyerEmail] = useState(() => user?.email || '');
  const [amountPaid, setAmountPaid] = useState(`₹${totalInr} INR`);
  const [transactionId, setTransactionId] = useState(
    () => initialDraft.transactionId || ''
  );
  const [paymentScreenshotUrl, setPaymentScreenshotUrl] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (user) {
      setBuyerName((prev) => prev || user.name);
      setBuyerContact((prev) => prev || user.contact);
      if (user.email) {
        setBuyerEmail((prev) => prev || user.email || '');
      }
    }
  }, [user]);

  useEffect(() => {
    saveCheckoutDraft({
      paymentMethod,
      buyerName,
      buyerContact,
      transactionId,
    });
  }, [paymentMethod, buyerName, buyerContact, transactionId]);

  useEffect(() => {
    const flushDraft = () => {
      saveCheckoutDraft({
        paymentMethod,
        buyerName,
        buyerContact,
        transactionId,
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushDraft);
    };
  }, [paymentMethod, buyerName, buyerContact, transactionId]);

  useEffect(() => {
    if (paymentMethod === 'USDT') {
      setAmountPaid(`$${totalUsdt.toFixed(2)} USDT`);
    } else if (paymentMethod === 'NayaPay') {
      setAmountPaid(`Rs ${roundedTotalPkr.toLocaleString('en-PK')} PKR`);
    } else {
      setAmountPaid(`₹${totalInr} INR`);
    }
  }, [paymentMethod, totalUsdt, totalInr, roundedTotalPkr]);

  const handleCopy = (value: string, label: string) => {
    onCopyText(value, label);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!buyerName.trim() || !buyerContact.trim() || !transactionId.trim()) {
      setErrorMsg(
        'Please fill in your Name, Telegram ID, and Transaction ID.'
      );
      return;
    }
    setErrorMsg('');
    const permanentRef =
      user?.referredByCode &&
      user?.referredByUserId &&
      user.referredByUserId !== user.id
        ? { code: user.referredByCode, referrerUserId: user.referredByUserId }
        : null;
    const linkRef =
      referral && referral.referrerUserId !== user?.id
        ? { code: referral.code, referrerUserId: referral.referrerUserId }
        : null;
    const attributedRef = permanentRef || linkRef;

    await onSubmitOrder({
      buyerName: buyerName.trim(),
      buyerContact: buyerContact.trim(),
      buyerEmail: buyerEmail.trim() || undefined,
      paymentMethod,
      amountPaid: amountPaid.trim(),
      transactionId: transactionId.trim(),
      paymentScreenshotUrl: paymentScreenshotUrl || undefined,
      totalPkr,
      totalUsdt,
      items,
      referredByCode: attributedRef?.code,
      referredByUserId: attributedRef?.referrerUserId,
    });
  };

  if (items.length === 0) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10 text-center">
        <p className="font-display font-semibold text-lg text-slate-800">
          No items selected for checkout
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 min-h-[44px] px-5 rounded-xl bg-violet-700 text-white text-sm font-semibold"
        >
          Return to Catalog
        </button>
      </section>
    );
  }

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5 rounded-xl px-2 -ml-2 hover:bg-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900">
            Checkout & Payment Verification
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Send payment to your preferred account below and submit the Transaction ID (TID).
          </p>
        </div>

        {!user && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold self-start sm:self-auto"
          >
            Optional: Sign In / Create Account
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Payment Method + Verification Form */}
        <div className="lg:col-span-7 space-y-5">
          {/* Payment Selector */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
            <h2 className="font-display font-semibold text-sm text-slate-900 mb-3">
              1. Select Payment Method
            </h2>

            <div className="grid grid-cols-3 gap-2">
              {(['NayaPay', 'PhonePe', 'USDT'] as PaymentMethod[]).map((method) => {
                const active = paymentMethod === method;
                const regionLabel =
                  method === 'NayaPay'
                    ? 'Pakistan · PKR'
                    : method === 'PhonePe'
                    ? 'Indian · INR'
                    : 'All World';
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`min-h-[58px] px-2 sm:px-3 py-2 rounded-xl border transition-all flex flex-col items-center justify-center gap-0.5 ${
                      active
                        ? 'bg-violet-700 text-white border-violet-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold leading-tight">
                      {method === 'USDT' ? (
                        <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      ) : method === 'NayaPay' ? (
                        <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      ) : (
                        <IndianRupee className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      )}
                      <span className="truncate">{method}</span>
                    </span>
                    <span
                      className={`text-[10px] sm:text-[11px] font-medium leading-tight ${
                        active ? 'text-violet-100' : 'text-slate-500'
                      }`}
                    >
                      {regionLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Account Details & QR Code Card */}
            <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-4">
              {paymentMethod === 'NayaPay' && (
                <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                  <PaymentQrBox
                    customQrUrl={paymentSettings.nayapayQrUrl}
                    qrValue={paymentSettings.nayapayNumber || 'NayaPay'}
                    label="NayaPay · Pakistan"
                    subtitle={paymentSettings.nayapayTitle}
                  />
                  <div className="flex-1 w-full space-y-3 min-w-0">
                    <div className="rounded-xl bg-violet-50 border border-violet-200 px-3.5 py-2.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-violet-700 block">
                        Payable in Pakistani Rupees (NayaPay · Auto PKR)
                      </span>
                      <p className="font-display font-extrabold text-2xl text-violet-950 tabular-nums mt-0.5">
                        Rs {roundedTotalPkr.toLocaleString('en-PK')} PKR
                      </p>
                      <p className="text-[11px] font-mono text-violet-800 mt-0.5">
                        ₹{totalInr.toLocaleString('en-IN')} INR × {pkrPerInrRate} = Rs {roundedTotalPkr.toLocaleString('en-PK')} PKR
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Account Name
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {paymentSettings.nayapayTitle}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">
                          NayaPay Number / ID
                        </p>
                        <p className="font-mono font-semibold text-xs sm:text-sm text-slate-900 break-all mt-0.5">
                          {paymentSettings.nayapayNumber}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            paymentSettings.nayapayNumber,
                            'NayaPay Number'
                          )
                        }
                        className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 hover:border-violet-300 text-xs font-semibold text-slate-800 flex items-center gap-1.5 shrink-0"
                      >
                        {copiedField === 'NayaPay Number' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>

                    <p className="text-xs text-slate-500 leading-relaxed">
                      Scan this QR or copy the NayaPay number above, send exact{' '}
                      <strong className="text-slate-700">
                        Rs {roundedTotalPkr.toLocaleString('en-PK')} PKR
                      </strong>
                      , then enter your Transaction ID (TID) below.
                    </p>
                  </div>
                </div>
              )}

              {paymentMethod === 'PhonePe' && (
                <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                  <PaymentQrBox
                    customQrUrl={
                      paymentSettings.phonepeQrUrl || DEFAULT_PHONEPE_QR_PATH
                    }
                    qrValue={
                      paymentSettings.phonepeUpiId || 'koderma72569440371@axl'
                    }
                    label="PhonePe · Indian"
                    subtitle={
                      paymentSettings.phonepeTitle ||
                      'Basanti Devi (PhonePe UPI)'
                    }
                  />
                  <div className="flex-1 w-full space-y-3 min-w-0">
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 block">
                        Payable in Indian Rupees (PhonePe / UPI)
                      </span>
                      <p className="font-display font-extrabold text-2xl text-emerald-900 tabular-nums mt-0.5">
                        ₹{totalInr.toLocaleString('en-IN')} INR
                      </p>
                      <p className="text-[11px] font-mono text-emerald-800 mt-0.5">
                        Pay exact ₹{totalInr.toLocaleString('en-IN')} INR via PhonePe / UPI
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Account Name
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {paymentSettings.phonepeTitle ||
                          'Basanti Devi (PhonePe UPI)'}
                      </span>
                    </div>

                    {paymentSettings.phonepeUpiId?.trim() && (
                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500">UPI ID</p>
                          <p className="font-mono font-semibold text-xs sm:text-sm text-slate-900 break-all mt-0.5">
                            {paymentSettings.phonepeUpiId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              paymentSettings.phonepeUpiId || '',
                              'PhonePe UPI ID'
                            )
                          }
                          className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 hover:border-violet-300 text-xs font-semibold text-slate-800 flex items-center gap-1.5 shrink-0"
                        >
                          {copiedField === 'PhonePe UPI ID' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {paymentSettings.phonepeUpiId &&
                      /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(
                        paymentSettings.phonepeUpiId.trim()
                      ) && (
                        <a
                          href={`upi://pay?pa=${encodeURIComponent(
                            paymentSettings.phonepeUpiId.trim()
                          )}&pn=${encodeURIComponent(
                            (
                              paymentSettings.phonepeTitle || 'Basanti Devi'
                            ).replace(/\s*\([^)]*\)\s*/g, '').trim() ||
                              'Basanti Devi'
                          )}&am=${totalInr}&cu=INR&tn=${encodeURIComponent(
                            'Expert Store Order'
                          )}`}
                          className="min-h-[42px] w-full px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                        >
                          <ExternalLink className="w-4 h-4 shrink-0" />
                          <span>
                            Pay ₹{totalInr.toLocaleString('en-IN')} in PhonePe /
                            UPI App
                          </span>
                        </a>
                      )}

                    <p className="text-xs text-slate-500 leading-relaxed">
                      Scan this QR with PhonePe, GPay, or Paytm, pay exact{' '}
                      <strong className="text-slate-700">
                        ₹{totalInr.toLocaleString('en-IN')} INR
                      </strong>
                      , then enter your 12-digit UTR / Transaction ID below.
                    </p>
                  </div>
                </div>
              )}

              {paymentMethod === 'USDT' && (
                <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                  <PaymentQrBox
                    customQrUrl={paymentSettings.usdtQrUrl}
                    qrValue={paymentSettings.usdtAddress}
                    label="USDT · All World"
                    subtitle={paymentSettings.usdtNetwork}
                  />
                  <div className="flex-1 w-full space-y-3 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500">
                        Supported Network
                      </span>
                      <span className="text-xs font-mono font-semibold text-violet-700">
                        {paymentSettings.usdtNetwork}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">
                          USDT Wallet Address
                        </p>
                        <p className="font-mono font-semibold text-xs sm:text-sm text-slate-900 break-all mt-0.5">
                          {paymentSettings.usdtAddress}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(paymentSettings.usdtAddress, 'USDT Wallet')
                        }
                        className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 hover:border-violet-300 text-xs font-semibold text-slate-800 flex items-center gap-1.5 shrink-0"
                      >
                        {copiedField === 'USDT Wallet' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Scan QR code with Binance / OKX / Trust Wallet or copy the address, send exact USDT, then enter your TxID below.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Buyer Details Form */}
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm text-slate-900">
                2. Enter Payment & Contact Details
              </h2>
              {user && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span className="truncate max-w-[140px]">
                    {user.username
                      ? `@${user.username}`
                      : user.email || user.name}
                  </span>
                </span>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Buyer Name
                </label>
                <input
                  type="text"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="e.g. Bilal Ahmed"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Telegram ID
                </label>
                <input
                  type="text"
                  value={buyerContact}
                  onChange={(e) => setBuyerContact(e.target.value)}
                  placeholder="e.g. @username"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Your Gmail / Email (Optional)
              </label>
              <input
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="e.g. name@gmail.com"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Amount Paid
                </label>
                <input
                  type="text"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  placeholder="e.g. Rs 500 PKR, ₹154 INR or $1.8 USDT"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono tabular-nums"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {paymentMethod === 'PhonePe'
                    ? 'UTR / Reference / Transaction ID'
                    : 'Transaction ID / TID / TxID'}
                </label>
                <input
                  type="text"
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  placeholder={
                    paymentMethod === 'PhonePe'
                      ? 'e.g. 432198765432'
                      : 'e.g. 84920194712'
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
                  required
                />
              </div>
            </div>

            <PaymentScreenshotUploader
              value={paymentScreenshotUrl}
              onChange={setPaymentScreenshotUrl}
              label="Upload Payment Screenshot (Recommended)"
              helperText="Attach your NayaPay, PhonePe, or USDT payment screenshot so the admin can view & approve your order quickly."
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-5 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Submitting Order...'
                  : 'Submit Order for Verification'}
              </span>
            </button>
            {!user && (
              <p className="text-[11px] text-slate-500 text-center">
                No login required — your order is saved automatically in <strong>My Orders</strong> on this device.
              </p>
            )}
          </form>
        </div>

        {/* Right: Order Summary */}
        <aside className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <h2 className="font-display font-semibold text-sm text-slate-900">
            Order Summary ({items.length})
          </h2>

          <div className="divide-y divide-slate-100">
            {items.map((item) => (
              <div
                key={item.productId}
                className="py-3 flex justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {item.title}
                  </p>
                  <p className="text-xs font-mono text-slate-500 truncate">
                    {formatProductTypeLabel(item.format)} · {item.fileName} × {item.quantity}
                  </p>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-sm font-bold text-slate-900">
                    ₹{convertPkrToInr(item.pricePkr * item.quantity, pkrPerInrRate).toLocaleString('en-IN')}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500">
                    ${(item.priceUsdt * item.quantity).toFixed(1)} · Rs {Math.round(item.pricePkr * item.quantity).toLocaleString('en-PK')}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Total</span>
            <div className="text-right tabular-nums">
              {paymentMethod === 'NayaPay' ? (
                <>
                  <p className="font-display font-extrabold text-xl text-violet-700">
                    Rs {roundedTotalPkr.toLocaleString('en-PK')} PKR
                  </p>
                  <p className="text-xs font-mono text-slate-500">
                    ≈ ₹{totalInr.toLocaleString('en-IN')} INR · ${totalUsdt.toFixed(2)} USDT
                  </p>
                </>
              ) : paymentMethod === 'PhonePe' ? (
                <>
                  <p className="font-display font-extrabold text-xl text-emerald-700">
                    ₹{totalInr.toLocaleString('en-IN')} INR
                  </p>
                  <p className="text-xs font-mono text-slate-500">
                    ≈ Rs {roundedTotalPkr.toLocaleString('en-PK')} PKR · ${totalUsdt.toFixed(2)} USDT
                  </p>
                </>
              ) : (
                <>
                  <p className="font-display font-extrabold text-xl text-violet-700">
                    ${totalUsdt.toFixed(2)} USDT
                  </p>
                  <p className="text-xs font-mono font-semibold text-slate-500">
                    ≈ ₹{totalInr.toLocaleString('en-IN')} INR · Rs {roundedTotalPkr.toLocaleString('en-PK')} PKR
                  </p>
                </>
              )}
            </div>
          </div>

          {referral && referral.referrerUserId !== user?.id && (
            <div className="rounded-xl bg-violet-50 border border-violet-200 px-3 py-2 text-xs text-violet-800 flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-violet-700 shrink-0" />
              <span>
                Referred by <strong>@{referral.code}</strong>
              </span>
            </div>
          )}

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-start gap-2.5 text-xs text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Once submitted, your order appears in <strong>My Orders</strong>. As soon as your TID is verified by the store admin, the direct download button unlocks automatically.
            </span>
          </div>
        </aside>
      </div>
    </section>
  );
}
