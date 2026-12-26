import { FormEvent, useEffect, useState } from 'react';
import { signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import { Eye, EyeOff, Lock, ShieldCheck, UserPlus, X } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  normalizeUsername,
  registerMemberWithPassword,
  signInMemberWithPassword,
} from '../services/firestoreStore';
import { lookupReferralCode } from '../services/walletStore';
import { ReferralCodeEntry, UserProfile } from '../types/store';

function formatOwnerAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message.toLowerCase() : '';
  if (raw.includes('popup-closed-by-user') || raw.includes('cancelled-popup-request')) {
    return 'Google sign-in window was closed before completing.';
  }
  if (raw.includes('unauthorized-domain') || raw.includes('popup-blocked')) {
    return 'Google Sign-In is blocked on this shared domain. Open the store Dev URL in Chrome to sign in as Owner.';
  }
  if (raw.includes('operation-not-allowed')) {
    return 'Please sign in using Owner Google Sign-In below.';
  }
  if (raw.includes('invalid-credential') || raw.includes('wrong-password')) {
    return 'Incorrect owner email or password.';
  }
  return 'Could not sign in as owner right now. Please try Owner Google Sign-In.';
}

interface AuthModalProps {
  open: boolean;
  referral?: ReferralCodeEntry | null;
  onClose: () => void;
  onOpenOwnerLogin?: () => void;
  onSuccess?: (profile: UserProfile, mode: 'signup' | 'signin') => void;
}

export function AuthModal({
  open,
  referral,
  onClose,
  onOpenOwnerLogin,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [contact, setContact] = useState('');
  const [inviteUidInput, setInviteUidInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setPassword('');
    setShowPassword(false);
    if (referral?.code) {
      setInviteUidInput(referral.code);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, referral?.code]);

  if (!open) return null;

  const switchMode = (nextMode: 'signup' | 'signin') => {
    setMode(nextMode);
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      let resolvedReferral = referral || null;
      if (mode === 'signup') {
        const cleanInvite = inviteUidInput.trim();
        if (cleanInvite && (!resolvedReferral || resolvedReferral.code !== cleanInvite.toLowerCase().replace(/^@+/, ''))) {
          const found = await lookupReferralCode(cleanInvite);
          if (found) resolvedReferral = found;
        }
      }

      const profile =
        mode === 'signup'
          ? await registerMemberWithPassword({
              username,
              name: username.trim(),
              contact,
              password,
              referral: resolvedReferral,
            })
          : await signInMemberWithPassword(username, password);

      onClose();
      if (onSuccess) onSuccess(profile, mode);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not complete sign in. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const normalizedPreview = normalizeUsername(username);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Member account sign in or sign up"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-md bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-2xl motion-safe:animate-[modalIn_180ms_cubic-bezier(0.16,1,0.3,1)] max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <h2 className="font-display font-bold text-lg text-slate-900">
              {mode === 'signup' ? 'Create Account' : 'Member Sign In'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 mb-4"
          role="tablist"
          aria-label="Account mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
              mode === 'signup'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign Up
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => switchMode('signin')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
              mode === 'signin'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Login
          </button>
        </div>

        <p className="text-xs text-slate-500 mb-3 leading-relaxed">
          {mode === 'signup'
            ? 'Just pick any simple username and password to create your account immediately.'
            : 'Enter your username and password to access your orders and downloads.'}
        </p>

        {mode === 'signup' && referral?.code && (
          <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                Invited by {referral.referrerName}
              </span>
              <span className="text-[11px] font-bold text-emerald-700">
                Auto-Linked ✓
              </span>
            </div>
            <p className="text-[11px] font-mono text-emerald-700/90 break-all">
              UID: {referral.code}
            </p>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 break-words">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. bilal786"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              minLength={3}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
              required
            />
            {mode === 'signup' && normalizedPreview && (
              <p className="mt-1 text-[11px] text-slate-500 font-mono">
                Your ID: @{normalizedPreview}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'signup' ? 'Minimum 4 characters' : 'Enter your password'
                }
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={4}
                className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Telegram ID{' '}
                  <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="e.g. @bilal786"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Inviter UID / Referral Code{' '}
                  <span className="text-slate-400 font-normal">(auto-filled from link)</span>
                </label>
                <input
                  type="text"
                  value={inviteUidInput}
                  onChange={(e) => setInviteUidInput(e.target.value)}
                  placeholder="Paste friend UID or code (optional)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            <span>
              {loading
                ? mode === 'signup'
                  ? 'Creating Account...'
                  : 'Logging In...'
                : mode === 'signup'
                ? 'Sign Up & Continue'
                : 'Login'}
            </span>
          </button>
        </form>

        {onOpenOwnerLogin && (
          <div className="mt-4 pt-3.5 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={onOpenOwnerLogin}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-violet-700 transition-colors"
            >
              <Lock className="w-3 h-3" />
              <span>Store Owner Sign In</span>
            </button>
          </div>
        )}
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
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showEmailLogin, setShowEmailLogin] = useState(false);
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setCode('');
    setOwnerEmail('');
    setOwnerPassword('');
    setShowEmailLogin(false);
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
      setError(formatOwnerAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleOwnerPasswordSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setError('');
    try {
      await signInWithEmailAndPassword(
        auth,
        ownerEmail.trim().toLowerCase(),
        ownerPassword
      );
    } catch (err) {
      setError(formatOwnerAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isAdminAccount) {
      setError('Please sign in with the authorized store owner Google account.');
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
              Only the authorized store owner Google account can unlock the Admin Panel to manage products, orders, and members.
            </p>
            {currentEmail && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 break-words">
                Currently signed in as <strong className="font-mono">{currentEmail}</strong>, which is not authorized. Please switch to the owner Google account below.
              </div>
            )}
            {error && (
              <p className="text-xs font-medium text-red-600 break-words">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={handleGoogleAdminSignIn}
              disabled={signingIn}
              className="w-full min-h-[46px] rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Owner Google Account'}
            </button>

            {!showEmailLogin ? (
              <button
                type="button"
                onClick={() => setShowEmailLogin(true)}
                className="w-full text-xs text-slate-500 hover:text-slate-800 font-medium pt-1"
              >
                Or use Owner Email &amp; Password
              </button>
            ) : (
              <form
                onSubmit={handleOwnerPasswordSignIn}
                className="pt-2 border-t border-slate-100 space-y-2.5"
              >
                <input
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="Owner Email"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono"
                  required
                />
                <input
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Owner Password"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                  required
                />
                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[40px] rounded-xl bg-slate-900 text-white text-xs font-semibold"
                >
                  {signingIn ? 'Signing in...' : 'Sign in with Password'}
                </button>
              </form>
            )}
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
