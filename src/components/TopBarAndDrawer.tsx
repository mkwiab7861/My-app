import { useEffect, useRef } from 'react';
import {
  Lock,
  Menu,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  User,
  X,
} from 'lucide-react';
import { AppView, StoreSettings, UserProfile } from '../types/store';
import { ResilientImage } from './ResilientImage';

interface TopBarAndDrawerProps {
  storeSettings: StoreSettings;
  cartCount: number;
  ordersCount: number;
  currentView: AppView;
  user: UserProfile | null;
  isAdminAccount: boolean;
  adminUnlocked: boolean;
  drawerOpen: boolean;
  onSetDrawerOpen: (open: boolean) => void;
  onNavigate: (view: AppView) => void;
  onOpenCart: () => void;
  onOpenAuth: () => void;
  onRequestAdmin: () => void;
  onLockAdmin: () => void;
}

export function TopBarAndDrawer({
  storeSettings,
  cartCount,
  ordersCount,
  currentView,
  user,
  isAdminAccount,
  adminUnlocked,
  drawerOpen,
  onSetDrawerOpen,
  onNavigate,
  onOpenCart,
  onOpenAuth,
  onRequestAdmin,
  onLockAdmin,
}: TopBarAndDrawerProps) {
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSetDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, onSetDrawerOpen]);
  const handleNav = (view: AppView) => {
    onNavigate(view);
    onSetDrawerOpen(false);
  };

  const displayStoreName =
    !storeSettings.storeName ||
    storeSettings.storeName === 'Asif Wingo Expert Store'
      ? 'Expert Store'
      : storeSettings.storeName;

  const displayAvatarUrl =
    !storeSettings.avatarUrl ||
    storeSettings.avatarUrl.includes('store_avatar_logo_1797327345079')
      ? '/src/assets/images/expert_store_logo_1797351843141.jpg'
      : storeSettings.avatarUrl;

  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);

  const handleBrandTap = () => {
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current !== null) {
      window.clearTimeout(logoTapTimerRef.current);
    }
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      onRequestAdmin();
      return;
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
    }, 2200);
    handleNav('catalog');
  };

  return (
    <>
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Hamburger + Circular Avatar + Brand Name */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onSetDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-violet-600 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleBrandTap}
              className="flex items-center gap-2.5 min-w-0 text-left focus-visible:outline-2 focus-visible:outline-violet-600 rounded-lg py-1"
            >
              <div className="w-9 h-9 rounded-full overflow-hidden ring-2 ring-violet-200 bg-violet-950 shadow-xs shrink-0">
                <ResilientImage
                  src={displayAvatarUrl}
                  alt={displayStoreName}
                  className="w-full h-full object-cover"
                  fallbackTitle="ES"
                />
              </div>
              <span className="font-display font-extrabold text-base sm:text-lg tracking-tight bg-gradient-to-r from-violet-800 via-purple-700 to-indigo-700 bg-clip-text text-transparent truncate">
                {displayStoreName}
              </span>
            </button>
          </div>

          {/* Right: Cart Button + Sign In / Account Button */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Shopping cart with ${cartCount} items`}
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-violet-600"
            >
              <ShoppingCart className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-violet-700 text-white text-[11px] font-semibold tabular-nums flex items-center justify-center leading-none">
                  {cartCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={user ? () => handleNav('profile') : onOpenAuth}
              className="min-h-[40px] px-3 sm:px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-violet-600"
            >
              <User className="w-4 h-4 shrink-0" />
              <span className="max-w-[96px] truncate">
                {user ? user.name.split(' ')[0] : 'Sign in'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Slide-out Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Store navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px] transition-opacity"
            onClick={() => onSetDrawerOpen(false)}
          />

          <aside className="relative z-10 w-[290px] max-w-[85vw] h-full bg-white shadow-2xl flex flex-col border-r border-slate-200 motion-safe:animate-[drawerInLeft_220ms_cubic-bezier(0.16,1,0.3,1)]">
            <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-full overflow-hidden ring-2 ring-violet-200 bg-violet-950 shrink-0">
                  <ResilientImage
                    src={displayAvatarUrl}
                    alt={displayStoreName}
                    className="w-full h-full object-cover"
                    fallbackTitle="ES"
                  />
                </div>
                <div className="min-w-0">
                  <p className="font-display font-extrabold text-sm bg-gradient-to-r from-violet-800 via-purple-700 to-indigo-700 bg-clip-text text-transparent truncate">
                    {displayStoreName}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {user
                      ? user.username
                        ? `@${user.username}`
                        : user.contact || user.email
                      : 'Digital Marketplace'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSetDrawerOpen(false)}
                aria-label="Close menu"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              <button
                type="button"
                onClick={() => handleNav('catalog')}
                className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                  currentView === 'catalog' || currentView === 'detail'
                    ? 'bg-violet-50 text-violet-800'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>Catalog</span>
              </button>

              <button
                type="button"
                onClick={() => handleNav('orders')}
                className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center justify-between gap-3 text-sm font-medium transition-colors ${
                  currentView === 'orders'
                    ? 'bg-violet-50 text-violet-800'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <PackageCheck className="w-4 h-4 shrink-0" />
                  <span>My Orders</span>
                </span>
                {ordersCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {ordersCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleNav('profile')}
                className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                  currentView === 'profile'
                    ? 'bg-violet-50 text-violet-800'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <User className="w-4 h-4 shrink-0" />
                <span>Profile</span>
              </button>

              {isAdminAccount && (
                <div className="pt-3 mt-3 border-t border-slate-200 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSetDrawerOpen(false);
                      if (adminUnlocked) {
                        onNavigate('admin');
                      } else {
                        onRequestAdmin();
                      }
                    }}
                    className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center justify-between gap-3 text-sm font-medium transition-colors ${
                      currentView === 'admin'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200/80'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {adminUnlocked ? (
                        <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      <span>Admin / Edit Mode</span>
                    </span>
                    <span className="text-[11px] opacity-75">
                      {adminUnlocked ? 'Open' : 'Locked'}
                    </span>
                  </button>

                  {adminUnlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        onLockAdmin();
                        onSetDrawerOpen(false);
                      }}
                      className="w-full min-h-[40px] px-3.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 text-left"
                    >
                      Lock Admin Mode
                    </button>
                  )}
                </div>
              )}
            </nav>

            <div className="p-4 border-t border-slate-200 bg-slate-50 text-xs text-slate-500 space-y-1.5">
              <p className="font-medium text-slate-700">Customer Support</p>
              <a
                href={
                  /^https?:\/\//i.test(storeSettings.supportTelegram.trim())
                    ? storeSettings.supportTelegram.trim()
                    : `https://t.me/${storeSettings.supportTelegram
                        .trim()
                        .replace(/^@/, '')}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="block text-sky-700 hover:underline truncate"
              >
                Telegram Contact: {storeSettings.supportTelegram}
              </a>
              <a
                href={
                  /^https?:\/\//i.test(
                    (
                      storeSettings.supportTelegramSupport ||
                      storeSettings.supportTelegram
                    ).trim()
                  )
                    ? (
                        storeSettings.supportTelegramSupport ||
                        storeSettings.supportTelegram
                      ).trim()
                    : `https://t.me/${(
                        storeSettings.supportTelegramSupport ||
                        storeSettings.supportTelegram
                      )
                        .trim()
                        .replace(/^@/, '')}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="block text-violet-700 hover:underline truncate"
              >
                Telegram Support:{' '}
                {storeSettings.supportTelegramSupport ||
                  storeSettings.supportTelegram}
              </a>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
