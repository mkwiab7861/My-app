import { FormEvent, useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Copy, Check, Lock, ShieldCheck, X } from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider } from '../firebase';

function formatAuthError(err: unknown): {
  message: string;
  needsExternalBrowser: boolean;
  needsDomainAuth: boolean;
} {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = `${code} ${raw}`.toLowerCase();

  if (
    lower.includes('popup-closed-by-user') ||
    lower.includes('cancelled-popup-request')
  ) {
    return {
      message:
        'Sign-in window was closed before completing. Please tap Continue with Google again.',
      needsExternalBrowser: false,
      needsDomainAuth: false,
    };
  }
  if (
    lower.includes('popup-blocked') ||
    lower.includes('operation-not-supported-in-this-environment') ||
    lower.includes('web-storage-unsupported') ||
    lower.includes('disallowed_useragent')
  ) {
    return {
      message:
        'Your browser or in-app browser (like Telegram) blocked Google Sign-In popup. Please allow popups or copy the link and open it in Chrome / Safari.',
      needsExternalBrowser: true,
      needsDomainAuth: false,
    };
  }
  if (lower.includes('unauthorized-domain')) {
    const host =
      typeof window !== 'undefined' ? window.location.hostname : '';
    return {
      message: `This domain (${host || 'current URL'}) needs to be added under Firebase Console → Authentication → Settings → Authorized domains.`,
      needsExternalBrowser: false,
      needsDomainAuth: true,
    };
  }
  if (lower.includes('network-request-failed')) {
    return {
      message:
        'Network connection failed during sign-in. Please check your internet connection and try again.',
      needsExternalBrowser: false,
      needsDomainAuth: false,
    };
  }
  if (lower.includes('account-exists-with-different-credential')) {
    return {
      message:
        'An account already exists with this email using another sign-in method.',
      needsExternalBrowser: false,
      needsDomainAuth: false,
    };
  }
  return {
    message:
      'Could not complete Google Sign-In here. Please try again or open this link in Chrome / Safari.',
    needsExternalBrowser: true,
    needsDomainAuth: false,
  };
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showBrowserHelp, setShowBrowserHelp] = useState(false);
  const [showDomainHelp, setShowDomainHelp] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setShowBrowserHelp(false);
    setShowDomainHelp(false);
    setCopiedUrl(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError('');
    setShowBrowserHelp(false);
    setShowDomainHelp(false);
    try {
      await signInWithPopup(auth, googleProvider);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err) {
      const formatted = formatAuthError(err);
      setError(formatted.message);
      setShowBrowserHelp(formatted.needsExternalBrowser);
      setShowDomainHelp(formatted.needsDomainAuth);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyValue = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-md bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-2xl motion-safe:animate-[modalIn_180ms_cubic-bezier(0.16,1,0.3,1)]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display font-bold text-lg text-slate-900">
            Sign in with Google
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-slate-500 mb-5 leading-relaxed">
          Sign in with your Google account so your orders, payment verifications, and unlocked downloads sync securely across all your devices.
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 space-y-2">
            <p className="break-words">{error}</p>
            {(showBrowserHelp || showDomainHelp) && (
              <button
                type="button"
                onClick={() =>
                  handleCopyValue(
                    showDomainHelp
                      ? window.location.hostname
                      : window.location.href
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 font-semibold hover:bg-red-50"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {showDomainHelp
                        ? 'Domain Copied'
                        : 'Link Copied — Open in Chrome'}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>
                      {showDomainHelp
                        ? 'Copy Domain Name'
                        : 'Copy Store Link for Chrome'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full min-h-[48px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.9 3.5 14.7 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
            />
          </svg>
          <span>{loading ? 'Connecting...' : 'Continue with Google'}</span>
        </button>
      </div>
    </div>
  );
}

interface PasscodeModalProps {
  open: boolean;
  expectedPasscode: string;
  currentEmail?: string | null;
  isAdminAccount: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function PasscodeModal({
  open,
  expectedPasscode,
  currentEmail,
  isAdminAccount,
  onClose,
  onSuccess,
}: PasscodeModalProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setCode('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleGoogleAdminSignIn = async () => {
    setSigningIn(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(formatAuthError(err).message);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isAdminAccount) {
      setError(`Please sign in with owner Google account (${ADMIN_EMAIL}) first.`);
      return;
    }
    if (code.trim() === expectedPasscode) {
      setError('');
      setCode('');
      onSuccess();
    } else {
      setError('Incorrect passcode. Default passcode is 1234.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Admin passcode"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-2xl motion-safe:animate-[modalIn_180ms_cubic-bezier(0.16,1,0.3,1)]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <h2 className="font-display font-bold text-base text-slate-900">
              Admin / Edit Mode
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close passcode dialog"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isAdminAccount ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 leading-relaxed">
              To protect live cloud data, Admin Mode requires signing in with the store owner Google account (
              <span className="font-mono font-semibold text-slate-800">
                {ADMIN_EMAIL}
              </span>
              ).
              {currentEmail ? ` Currently signed in as ${currentEmail}.` : ''}
            </p>
            {error && (
              <p className="text-xs font-medium text-red-600">{error}</p>
            )}
            <button
              type="button"
              onClick={handleGoogleAdminSignIn}
              disabled={signingIn}
              className="w-full min-h-[46px] rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Owner Google Account'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="truncate">Owner verified: {currentEmail}</span>
            </div>

            <p className="text-xs text-slate-500">
              Enter your store admin passcode (default:{' '}
              <span className="font-mono font-semibold text-slate-700">
                1234
              </span>
              ).
            </p>

            <input
              type="password"
              inputMode="numeric"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError('');
              }}
              placeholder="Enter passcode"
              autoFocus
              className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-violet-600 focus:outline-none text-center font-mono text-lg tracking-widest"
              required
            />

            {error && (
              <p className="text-xs font-medium text-red-600 text-center">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              Unlock Admin Mode
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
