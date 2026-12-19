import { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  CheckCircle2,
  Loader2,
  Mail,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider } from '../firebase';
import { Order, UserProfile } from '../types/store';
import { verifyOrderApproveToken } from '../utils/orderAlerts';

interface EmailApproveModalProps {
  orderId: string | null;
  token: string | null;
  orders: Order[];
  members: UserProfile[];
  isAdminAccount: boolean;
  onApprove: (order: Order) => Promise<void>;
  onOpenAdmin: () => void;
  onClose: () => void;
}

export function EmailApproveModal({
  orderId,
  token,
  orders,
  members,
  isAdminAccount,
  onApprove,
  onOpenAdmin,
  onClose,
}: EmailApproveModalProps) {
  const [verifying, setVerifying] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [tokenError, setTokenError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvedDone, setApprovedDone] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!orderId || !token) return;
    let active = true;
    setVerifying(true);
    setTokenError('');
    setApprovedDone(false);
    setActionError('');
    verifyOrderApproveToken(orderId, token)
      .then((res) => {
        if (!active) return;
        setTokenValid(res.valid);
        if (!res.valid) {
          setTokenError(res.error || 'Approval link is invalid or expired.');
        }
      })
      .finally(() => {
        if (active) setVerifying(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, token]);

  if (!orderId || !token) return null;

  const targetOrder = orders.find((o) => o.id === orderId) || null;
  const member = targetOrder
    ? members.find((m) => m.id === targetOrder.userId)
    : undefined;
  const displayUsername =
    targetOrder?.buyerUsername || member?.username || '';
  const displayEmail = targetOrder?.buyerEmail || member?.email || '';
  const alreadyApproved =
    approvedDone || targetOrder?.status === 'Verified / Approved';

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setActionError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not sign in with Google right now.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleConfirmApprove = async () => {
    if (!targetOrder) return;
    setApproving(true);
    setActionError('');
    try {
      await onApprove(targetOrder);
      setApprovedDone(true);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to approve order.'
      );
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Approve Order from Email"
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Gmail Order Approval
              </h2>
              <p className="text-xs font-mono text-slate-500">{orderId}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {verifying ? (
          <div className="py-8 flex flex-col items-center gap-2 text-sm text-slate-600">
            <Loader2 className="w-6 h-6 animate-spin text-violet-700" />
            <span>Verifying approval link...</span>
          </div>
        ) : !tokenValid ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 text-xs text-red-700">
              {tokenError || 'This approval link is invalid or expired.'}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold"
            >
              Close
            </button>
          </div>
        ) : !isAdminAccount ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-violet-50 border border-violet-200 px-3.5 py-3 text-xs text-violet-900 leading-relaxed">
              Sign in with your owner Gmail (
              <strong className="font-mono">{ADMIN_EMAIL}</strong>) to confirm
              and approve order <strong>{orderId}</strong>.
            </div>
            {actionError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {actionError}
              </p>
            )}
            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[46px] rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {signingIn ? 'Signing in...' : 'Sign in with Gmail & Approve'}
              </span>
            </button>
          </div>
        ) : !targetOrder ? (
          <div className="py-6 text-center space-y-2">
            <Loader2 className="w-5 h-5 animate-spin text-violet-700 mx-auto" />
            <p className="text-xs text-slate-600">
              Loading order {orderId} from live cloud...
            </p>
          </div>
        ) : alreadyApproved ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-center space-y-1.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="font-display font-bold text-sm text-emerald-900">
                Order Approved &amp; Links Unlocked!
              </p>
              <p className="text-xs text-emerald-700">
                {targetOrder.buyerName} can now open/download their files directly from My Orders.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenAdmin}
                className="min-h-[44px] rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs sm:text-sm font-semibold"
              >
                Open Admin Panel
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Buyer</span>
                <span className="font-semibold text-slate-900">
                  {targetOrder.buyerName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 inline-flex items-center gap-1">
                  <User className="w-3 h-3" /> Username
                </span>
                <span className="font-mono font-semibold text-violet-700">
                  {displayUsername
                    ? `@${displayUsername}`
                    : targetOrder.userId.startsWith('g_')
                    ? 'Guest Buyer'
                    : 'Member'}
                </span>
              </div>
              {displayEmail && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 inline-flex items-center gap-1">
                    <Mail className="w-3 h-3" /> Gmail
                  </span>
                  <span className="font-mono font-semibold text-slate-800 truncate">
                    {displayEmail}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Telegram</span>
                <span className="font-mono text-slate-800">
                  {targetOrder.buyerContact}
                </span>
              </div>
              <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200">
                <span className="text-slate-500">Payment</span>
                <span className="font-semibold text-slate-900">
                  {targetOrder.paymentMethod} · {targetOrder.amountPaid}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">TID / UTR</span>
                <span className="font-mono font-bold text-emerald-700 break-all text-right">
                  {targetOrder.transactionId}
                </span>
              </div>
            </div>

            {actionError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {actionError}
              </p>
            )}

            <button
              type="button"
              disabled={approving}
              onClick={handleConfirmApprove}
              className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {approving
                  ? 'Approving Order...'
                  : 'Approve Order & Unlock Links'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
