import { FormEvent, useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  linkWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserPlus, X } from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider } from '../firebase';
import {
  normalizeUsername,
  registerMemberWithPassword,
  signInMemberWithPassword,
} from '../services/firestoreStore';

function formatPasswordAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = `${code} ${raw}`.toLowerCase();

  if (
    lower.includes('operation-not-allowed') ||
    lower.includes('admin-restricted-operation')
  ) {
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Please enable Email/Password under Authentication → Sign-in method.';
  }
  if (lower.includes('email-already-in-use')) {
    return 'This username is already registered. Please sign in or pick another username.';
  }
  if (
    lower.includes('invalid-credential') ||
    lower.includes('wrong-password') ||
    lower.includes('user-not-found') ||
    lower.includes('invalid-login-credentials')
  ) {
    return 'Incorrect username or password. Please check and try again.';
  }
  if (lower.includes('weak-password')) {
    return 'Password must be at least 6 characters long.';
  }
  if (lower.includes('too-many-requests')) {
    return 'Too many failed attempts. Please wait a moment and try again.';
  }
  if (lower.includes('network-request-failed')) {
    return 'Network connection failed. Please check your internet and try again.';
  }
  if (lower.includes('popup-closed-by-user') || lower.includes('cancelled-popup-request')) {
    return 'Sign-in window was closed before completing.';
  }
  if (lower.includes('unauthorized-domain')) {
    return 'Google popup is blocked on this domain. Use Owner Email & Password above instead.';
  }
  if (err instanceof Error && err.message && !err.message.includes('Firebase:')) {
    return err.message;
  }
  return 'Could not sign in right now. Please verify your details and try again.';
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (mode: 'signup' | 'signin') => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setPassword('');
    setShowPassword(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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
      if (mode === 'signup') {
        await registerMemberWithPassword({
          username,
          name: fullName,
          contact,
          password,
        });
      } else {
        await signInMemberWithPassword(username, password);
      }
      onClose();
      if (onSuccess) onSuccess(mode);
    } catch (err) {
      setError(formatPasswordAuthError(err));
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
              {mode === 'signup' ? 'Create Member Account' : 'Member Sign In'}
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
            Create Account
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
            Sign In
          </button>
        </div>

        <p className="text-xs text-slate-500 mb-4 leading-relaxed">
          {mode === 'signup'
            ? 'No Gmail needed — pick any simple username & password so your orders and downloads stay saved permanently.'
            : 'Enter your username and password to view your orders and unlock approved downloads.'}
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 break-words">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Bilal Ahmed"
                autoComplete="name"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                required
              />
            </div>
          )}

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
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm font-mono"
              required
            />
            {mode === 'signup' && normalizedPreview && (
              <p className="mt-1 text-[11px] text-slate-500 font-mono">
                Your login ID: @{normalizedPreview}
              </p>
            )}
          </div>

          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Telegram ID or Phone Number
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="e.g. @bilal786 or 03001234567"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                required
              />
            </div>
          )}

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
                  mode === 'signup' ? 'Minimum 6 characters' : 'Enter your password'
                }
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={6}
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

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            <span>
              {loading
                ? mode === 'signup'
                  ? 'Creating Account...'
                  : 'Signing In...'
                : mode === 'signup'
                ? 'Create Account & Continue'
                : 'Sign In'}
            </span>
          </button>
        </form>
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
  const [ownerEmail, setOwnerEmail] = useState(ADMIN_EMAIL);
  const [ownerPassword, setOwnerPassword] = useState('');
  const [newLinkedPassword, setNewLinkedPassword] = useState('');
  const [showLinkPassword, setShowLinkPassword] = useState(false);
  const [linkStatus, setLinkStatus] = useState('');
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setCode('');
    setOwnerEmail(ADMIN_EMAIL);
    setOwnerPassword('');
    setNewLinkedPassword('');
    setShowLinkPassword(false);
    setLinkStatus('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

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
      setError(formatPasswordAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleAdminSignIn = async () => {
    setSigningIn(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(formatPasswordAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleLinkOwnerPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !auth.currentUser.email) return;
    if (newLinkedPassword.length < 6) {
      setError('Owner password must be at least 6 characters.');
      return;
    }
    setSigningIn(true);
    setError('');
    setLinkStatus('');
    try {
      const cred = EmailAuthProvider.credential(
        auth.currentUser.email,
        newLinkedPassword
      );
      await linkWithCredential(auth.currentUser, cred);
      setNewLinkedPassword('');
      setShowLinkPassword(false);
      setLinkStatus(
        'Owner password linked! You can now sign into Admin on any link using Email & Password.'
      );
    } catch (err) {
      setError(formatPasswordAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isAdminAccount) {
      setError(`Please sign in with owner account (${ADMIN_EMAIL}) first.`);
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

  const hasPasswordLinked = Boolean(
    auth.currentUser?.providerData?.some((p) => p.providerId === 'password')
  );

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
              Sign in with the verified store owner account (
              <span className="font-mono font-semibold text-slate-800">
                {ADMIN_EMAIL}
              </span>
              ) to manage products, orders, and members.
            </p>
            {currentEmail && (
              <p className="text-[11px] text-slate-500">
                Currently signed in as: <span className="font-mono">{currentEmail}</span>
              </p>
            )}
            {error && (
              <p className="text-xs font-medium text-red-600 break-words">
                {error}
              </p>
            )}
            <form onSubmit={handleOwnerPasswordSignIn} className="space-y-2.5">
              <input
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="Owner Email"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-violet-600 focus:outline-none text-xs font-mono"
                required
              />
              <input
                type="password"
                value={ownerPassword}
                onChange={(e) => setOwnerPassword(e.target.value)}
                placeholder="Owner Password"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-violet-600 focus:outline-none text-sm"
                required
              />
              <button
                type="submit"
                disabled={signingIn}
                className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold"
              >
                {signingIn ? 'Signing in...' : 'Sign in with Owner Password'}
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleGoogleAdminSignIn}
                disabled={signingIn}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium"
              >
                Owner Google Sign-In (Dev Setup)
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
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

            {linkStatus && (
              <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                {linkStatus}
              </p>
            )}

            {!hasPasswordLinked && !showLinkPassword && (
              <button
                type="button"
                onClick={() => setShowLinkPassword(true)}
                className="w-full text-xs text-violet-700 hover:underline font-medium inline-flex items-center justify-center gap-1.5 pt-1"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Set Owner Password for Shared Link Admin Access</span>
              </button>
            )}

            {showLinkPassword && (
              <form
                onSubmit={handleLinkOwnerPassword}
                className="pt-2 border-t border-slate-100 space-y-2"
              >
                <input
                  type="password"
                  value={newLinkedPassword}
                  onChange={(e) => setNewLinkedPassword(e.target.value)}
                  placeholder="Choose Owner Password (min 6 chars)"
                  minLength={6}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                  required
                />
                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[38px] rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold"
                >
                  {signingIn ? 'Saving...' : 'Save Owner Password'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
