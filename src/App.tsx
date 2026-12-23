/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  CheckCircle2,
  Flame,
  Headphones,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal, PasscodeModal } from './components/AuthAndPasscodeModals';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { EmailApproveModal } from './components/EmailApproveModal';
import { OrdersView, ProfileView } from './components/OrdersAndProfileViews';
import { ProductCard } from './components/ProductCard';
import { ProductDetailView } from './components/ProductDetailView';
import { RealActivityTicker } from './components/RealActivityTicker';
import { SupportModal } from './components/SupportModal';
import { TopBarAndDrawer } from './components/TopBarAndDrawer';
import { WalletAndReferralView } from './components/WalletAndReferralView';
import {
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PRODUCTS,
  DEFAULT_STORE_SETTINGS,
} from './data/defaultStore';
import { ADMIN_EMAIL, auth } from './firebase';
import {
  addGuestOrderLocally,
  clearAllProductsFromFirestore,
  clearMemberSession,
  createOrderInFirestore,
  deleteOrderFromFirestore,
  deleteProductFromFirestore,
  fetchAdminDeliverables,
  getOrCreateGuestId,
  loadSavedGuestOrders,
  loadSavedMemberSession,
  refreshMemberProfile,
  saveMemberSession,
  savePaymentSettingsToFirestore,
  saveProductToFirestore,
  saveStoreSettingsToFirestore,
  fetchSingleProductDeliverable,
  recordProductStat,
  seedDefaultStoreToFirestore,
  subscribeGuestOrders,
  subscribeMembers,
  subscribeOrders,
  subscribeProductStats,
  subscribePublicActivity,
  subscribePublicStore,
  syncOrCreateUserProfile,
  updateOrderStatusInFirestore,
  updateUserProfileInFirestore,
} from './services/firestoreStore';
import {
  AppView,
  CartItem,
  CategoryFilter,
  convertPkrToInr,
  formatProductTypeLabel,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentSettings,
  Product,
  ProductStats,
  PublicActivity,
  ReferralCodeEntry,
  ReferralRecord,
  ReferralSettings,
  StoreDataBackup,
  StoreSettings,
  SupportTicket,
  UserProfile,
  WalletSummary,
  WalletTransaction,
} from './types/store';
import {
  buildProductShareUrl,
  creditOrderReferralCommission,
  debitWalletForApprovedOrder,
  DEFAULT_REFERRAL_SETTINGS,
  loadReferralCodeLocal,
  lookupReferralCode,
  resolvePublicSiteBaseUrl,
  saveReferralCodeLocal,
  saveReferralSettingsToFirestore,
  subscribeAdminWalletTransactions,
  subscribeReferralSettings,
  subscribeUserReferrals,
  subscribeUserWalletTransactions,
  subscribeWalletSummary,
} from './services/walletStore';
import {
  createSupportTicket,
  loadSavedSupportTicketIds,
  saveSupportTicketId,
  subscribeAdminSupportTickets,
  subscribeMySupportTickets,
} from './services/supportStore';
import {
  buildNavHash,
  clearCheckoutDraft,
  copyTextReliable,
  loadAdminUnlocked,
  loadCart,
  loadNavState,
  loadWishlistIds,
  markProductVisitedOnce,
  normalizeDownloadUrl,
  parseHashNavState,
  saveAdminUnlocked,
  saveCart,
  saveNavState,
  saveWishlistIds,
  triggerFileDownload,
} from './utils/storage';
import { sendOrderEmailAlert } from './utils/orderAlerts';

const CATEGORY_FILTERS: CategoryFilter[] = [
  'All Files',
  'HTML Hack',
  'Trick Videos',
  'PDF Learning',
];

export default function App() {
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(
    DEFAULT_PAYMENT_SETTINGS
  );
  const [cloudProducts, setCloudProducts] = useState<Product[] | null>(null);
  const [settingsStatus, setSettingsStatus] = useState<
    'loading' | 'exists' | 'missing'
  >('loading');
  const [paymentsStatus, setPaymentsStatus] = useState<
    'loading' | 'exists' | 'missing'
  >('loading');
  const [orders, setOrders] = useState<Order[]>([]);
  const [guestOrders, setGuestOrders] = useState<Order[]>(() =>
    loadSavedGuestOrders()
  );
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [adminDeliverables, setAdminDeliverables] = useState<
    Record<string, string>
  >({});
  const [productStats, setProductStats] = useState<Record<string, ProductStats>>(
    {}
  );
  const [adminSupportTickets, setAdminSupportTickets] = useState<
    SupportTicket[]
  >([]);
  const [mySupportTickets, setMySupportTickets] = useState<SupportTicket[]>([]);
  const [savedSupportTicketIds, setSavedSupportTicketIds] = useState<string[]>(
    () => loadSavedSupportTicketIds()
  );
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportInitialOrderId, setSupportInitialOrderId] = useState<
    string | null
  >(null);
  const [referralSettings, setReferralSettings] = useState<ReferralSettings>(
    DEFAULT_REFERRAL_SETTINGS
  );
  const [activeReferral, setActiveReferral] =
    useState<ReferralCodeEntry | null>(null);
  const [walletSummary, setWalletSummary] = useState<WalletSummary>({
    userId: '',
    balanceInr: 0,
    totalDepositedInr: 0,
    totalWithdrawnInr: 0,
    totalReferralEarnedInr: 0,
    referralCount: 0,
  });
  const [userWalletTxs, setUserWalletTxs] = useState<WalletTransaction[]>([]);
  const [myReferrals, setMyReferrals] = useState<ReferralRecord[]>([]);
  const [adminWalletTxs, setAdminWalletTxs] = useState<WalletTransaction[]>([]);
  const [publicActivities, setPublicActivities] = useState<PublicActivity[]>([]);

  const storeHydrated =
    cloudProducts !== null &&
    settingsStatus !== 'loading' &&
    paymentsStatus !== 'loading';

  const isCloudSeeded =
    settingsStatus === 'exists' ||
    paymentsStatus === 'exists' ||
    (cloudProducts !== null && cloudProducts.length > 0);

  const products: Product[] = useMemo(() => {
    if (!storeHydrated) return [];
    return isCloudSeeded ? cloudProducts ?? [] : DEFAULT_PRODUCTS;
  }, [storeHydrated, isCloudSeeded, cloudProducts]);

  const [cart, setCart] = useState<CartItem[]>(() => loadCart());
  const [authReady, setAuthReady] = useState(false);
  const [memberUser, setMemberUser] = useState<UserProfile | null>(() =>
    loadSavedMemberSession()
  );
  const [firebaseUser, setFirebaseUser] = useState<UserProfile | null>(null);
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(null);
  const [firebaseEmailVerified, setFirebaseEmailVerified] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(() =>
    loadAdminUnlocked()
  );

  const [initialNav] = useState(() => loadNavState());
  const [currentView, setCurrentView] = useState<AppView>(
    () => initialNav.currentView
  );
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    () => initialNav.selectedProductId
  );
  const [checkoutMode, setCheckoutMode] = useState<'cart' | 'buyNow'>(
    () => initialNav.checkoutMode
  );
  const [buyNowProduct, setBuyNowProduct] = useState<Product | null>(
    () => initialNav.buyNowProduct
  );
  const [submittingOrder, setSubmittingOrder] = useState(false);

  const [activeCategory, setActiveCategory] = useState<CategoryFilter>(
    () => initialNav.activeCategory
  );
  const [searchQuery, setSearchQuery] = useState(() => initialNav.searchQuery);
  const [sortOption, setSortOption] = useState<
    'newest' | 'priceLow' | 'priceHigh' | 'freeOnly' | 'saved'
  >('newest');
  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    loadWishlistIds()
  );
  const [trackedOrders, setTrackedOrders] = useState<Order[]>([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<Error | null>(null);
  const [emailApproveParams, setEmailApproveParams] = useState<{
    orderId: string;
    token: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const sp = new URLSearchParams(window.location.search);
    const oid = (sp.get('approveOrder') || '').trim();
    const tok = (sp.get('approveToken') || '').trim();
    return oid && tok ? { orderId: oid, token: tok } : null;
  });

  const scrollRestoredRef = useRef(false);
  const lastScrollSaveRef = useRef(0);
  const syncedApprovedOrdersRef = useRef<Set<string>>(new Set());
  const lastViewTrackRef = useRef<Record<string, number>>({});

  if (syncError) {
    throw syncError;
  }

  const isAdminAccount = Boolean(
    firebaseEmail &&
      firebaseEmailVerified &&
      firebaseEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const user = isAdminAccount
    ? firebaseUser
    : memberUser ?? firebaseUser;

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 2600);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => saveCart(cart), [cart]);
  useEffect(() => saveAdminUnlocked(adminUnlocked), [adminUnlocked]);
  useEffect(() => saveWishlistIds(wishlistIds), [wishlistIds]);

  const handleToggleWishlist = (productId: string) => {
    setWishlistIds((prev) => {
      const exists = prev.includes(productId);
      showToast(exists ? 'Removed from saved' : 'Saved to wishlist');
      return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
    });
  };

  const compactProductSnapshot = (p: Product | null): Product | null => {
    if (!p) return null;
    return {
      ...p,
      previewImage: p.previewImage.startsWith('data:') ? '' : p.previewImage,
      thumbnails: [],
    };
  };

  useEffect(() => {
    saveNavState({
      currentView,
      selectedProductId,
      checkoutMode,
      buyNowProduct: compactProductSnapshot(buyNowProduct),
      activeCategory,
      searchQuery,
      scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
    });
  }, [
    currentView,
    selectedProductId,
    checkoutMode,
    buyNowProduct,
    activeCategory,
    searchQuery,
  ]);

  // Flush exact page + scroll position when user switches to another app or backgrounds tab
  useEffect(() => {
    const flushState = () => {
      saveNavState({
        currentView,
        selectedProductId,
        checkoutMode,
        buyNowProduct: compactProductSnapshot(buyNowProduct),
        activeCategory,
        searchQuery,
        scrollY: window.scrollY,
      });
    };

    const handleScroll = () => {
      const now = Date.now();
      if (now - lastScrollSaveRef.current > 350) {
        lastScrollSaveRef.current = now;
        flushState();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushState();
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pagehide', flushState);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pagehide', flushState);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    currentView,
    selectedProductId,
    checkoutMode,
    buyNowProduct,
    activeCategory,
    searchQuery,
  ]);

  // Sync URL cleanly (?p= for products so Netlify links are directly shareable, hash for other views)
  useEffect(() => {
    try {
      const search = new URLSearchParams(window.location.search || '');
      const cleanPath = window.location.pathname.startsWith('/product/')
        ? '/'
        : window.location.pathname;
      const targetHash =
        currentView === 'detail' ? '' : buildNavHash(currentView, selectedProductId);

      if (currentView === 'detail' && selectedProductId) {
        search.set('p', selectedProductId);
        search.delete('product');
      } else {
        search.delete('p');
        search.delete('product');
      }

      const qs = search.toString();
      const nextUrl = `${cleanPath}${qs ? `?${qs}` : ''}${targetHash}`;
      const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (currentFull !== nextUrl) {
        window.history.replaceState(
          { view: currentView, productId: selectedProductId },
          '',
          nextUrl
        );
      }
    } catch {
      // ignore history error
    }
  }, [currentView, selectedProductId]);

  useEffect(() => {
    const checkOwnerTrigger = () => {
      try {
        const search = new URLSearchParams(window.location.search);
        const hash = (window.location.hash || '').toLowerCase();
        if (search.get('owner') === '1') {
          setPasscodeModalOpen(true);
        } else if (
          isAdminAccount &&
          (hash === '#admin' || hash === '#v=admin')
        ) {
          setPasscodeModalOpen(true);
        }
      } catch {
        // ignore URL error
      }
    };
    checkOwnerTrigger();
    window.addEventListener('hashchange', checkOwnerTrigger);
    return () => window.removeEventListener('hashchange', checkOwnerTrigger);
  }, [isAdminAccount]);

  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseHashNavState();
      setCurrentView(parsed.view || 'catalog');
      if (parsed.productId !== undefined) {
        setSelectedProductId(parsed.productId);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Restore scroll position once store data finishes loading (never scroll down on direct product share links)
  useEffect(() => {
    if (!storeHydrated || scrollRestoredRef.current) return;
    scrollRestoredRef.current = true;
    if (initialNav.fromDirectLink) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (initialNav.scrollY > 0) {
      requestAnimationFrame(() => {
        window.scrollTo({ top: initialNav.scrollY, behavior: 'auto' });
      });
    }
  }, [storeHydrated, initialNav.scrollY, initialNav.fromDirectLink]);

  // Redirect away from admin until verified owner unlocks it; prompt owner sign-in/passcode modal
  useEffect(() => {
    if (!authReady) return;
    if (currentView === 'admin' && (!isAdminAccount || !adminUnlocked)) {
      setPasscodeModalOpen(true);
      setCurrentView('catalog');
    }
  }, [authReady, currentView, isAdminAccount, adminUnlocked]);

  const navigateTo = (
    view: AppView,
    opts?: {
      productId?: string | null;
      scrollTop?: boolean;
    }
  ) => {
    const nextProductId =
      opts?.productId !== undefined ? opts.productId : selectedProductId;
    if (opts?.productId !== undefined) {
      setSelectedProductId(opts.productId);
    }
    setCurrentView(view);
    try {
      const search = new URLSearchParams(window.location.search || '');
      const cleanPath = window.location.pathname.startsWith('/product/')
        ? '/'
        : window.location.pathname;
      const nextHash =
        view === 'detail' ? '' : buildNavHash(view, nextProductId);
      if (view === 'detail' && nextProductId) {
        search.set('p', nextProductId);
        search.delete('product');
      } else {
        search.delete('p');
        search.delete('product');
      }
      const qs = search.toString();
      const nextUrl = `${cleanPath}${qs ? `?${qs}` : ''}${nextHash}`;
      window.history.pushState(
        { view, productId: nextProductId },
        '',
        nextUrl
      );
    } catch {
      // ignore history error
    }
    if (opts?.scrollTop !== false) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const isTransientNetworkError = (err: unknown): boolean => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const lower = raw.toLowerCase();
    return (
      lower.includes('unavailable') ||
      lower.includes('client is offline') ||
      lower.includes('failed to get document') ||
      lower.includes('network')
    );
  };

  // 1. Auth readiness gate (Owner Google Auth + Saved Member Session refresh)
  useEffect(() => {
    const saved = loadSavedMemberSession();
    if (saved) {
      refreshMemberProfile(saved.id)
        .then((fresh) => {
          if (fresh) {
            setMemberUser(fresh);
          } else {
            clearMemberSession();
            setMemberUser(null);
          }
        })
        .catch(() => {
          // Keep offline saved session on transient network error
        });
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setFirebaseUser(null);
        setFirebaseEmail(null);
        setFirebaseEmailVerified(false);
        setAdminUnlocked(false);
        setAdminDeliverables({});
        setMembers([]);
        setAuthReady(true);
        return;
      }

      const verified =
        fbUser.emailVerified ||
        fbUser.providerData.some((p) => p.providerId === 'google.com');
      setFirebaseEmail(fbUser.email);
      setFirebaseEmailVerified(verified);

      const fallbackProfile: UserProfile = {
        id: fbUser.uid,
        name: fbUser.displayName || 'Store Owner',
        contact: fbUser.email || '',
        email: fbUser.email || '',
        authProvider: 'google',
        signedInAt: new Date().toISOString(),
      };
      try {
        const profile = await syncOrCreateUserProfile(fbUser);
        setFirebaseUser(profile);
      } catch (err) {
        try {
          await fbUser.getIdToken(true);
          const retriedProfile = await syncOrCreateUserProfile(fbUser);
          setFirebaseUser(retriedProfile);
        } catch (retryErr) {
          setFirebaseUser(fallbackProfile);
          if (isTransientNetworkError(retryErr) || isTransientNetworkError(err)) {
            showToast('Connection unstable — signed in with offline profile.');
          }
        }
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // 2. Public storefront live subscription (products, settings, payments)
  useEffect(() => {
    const unsub = subscribePublicStore(
      (nextSettings, exists) => {
        setStoreSettings((prev) => ({
          ...nextSettings,
          adminPasscode: prev.adminPasscode,
        }));
        setSettingsStatus(exists ? 'exists' : 'missing');
      },
      (nextPayments, exists) => {
        setPaymentSettings(nextPayments);
        setPaymentsStatus(exists ? 'exists' : 'missing');
      },
      (nextCloudProducts) => {
        setCloudProducts(nextCloudProducts);
      },
      (err) => {
        if (isTransientNetworkError(err)) {
          showToast('Connection interrupted — reconnecting...');
        } else {
          setSyncError(err);
        }
      }
    );
    return unsub;
  }, []);

  // 2b. Public referral settings + public real activity feed + ?ref= link capture
  useEffect(() => {
    const unsub = subscribeReferralSettings(setReferralSettings);
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = subscribePublicActivity(setPublicActivities);
    return unsub;
  }, []);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const urlRef = (sp.get('ref') || '').trim();
      if (urlRef) saveReferralCodeLocal(urlRef);
      const storedCode = urlRef || loadReferralCodeLocal();
      if (!storedCode) return;
      let active = true;
      lookupReferralCode(storedCode)
        .then((entry) => {
          if (active && entry) setActiveReferral(entry);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    } catch {
      // ignore URL error
    }
  }, []);

  // 3. Authenticated orders + saved guest orders live sync & admin deliverables/members
  const uid = user?.id;
  const guestOrderIdsKey = useMemo(
    () => guestOrders.map((o) => o.id).join(','),
    [guestOrders]
  );

  useEffect(() => {
    if (uid || !guestOrderIdsKey) return;
    const ids = guestOrderIdsKey.split(',').filter(Boolean);
    const unsubGuest = subscribeGuestOrders(
      ids,
      (liveGuestOrders) => setGuestOrders(liveGuestOrders),
      (err) => {
        if (isTransientNetworkError(err)) {
          showToast('Connection interrupted — reconnecting...');
        } else {
          setSyncError(err);
        }
      }
    );
    return unsubGuest;
  }, [uid, guestOrderIdsKey]);

  useEffect(() => {
    if (!authReady || !uid) {
      setOrders([]);
      setWalletSummary({
        userId: '',
        balanceInr: 0,
        totalDepositedInr: 0,
        totalWithdrawnInr: 0,
        totalReferralEarnedInr: 0,
        referralCount: 0,
      });
      setUserWalletTxs([]);
      setMyReferrals([]);
      return;
    }
    const unsubOrders = subscribeOrders(
      uid,
      isAdminAccount,
      (cloudOrders) => setOrders(cloudOrders),
      (err) => {
        if (isTransientNetworkError(err)) {
          showToast('Connection interrupted — reconnecting...');
        } else {
          setSyncError(err);
        }
      }
    );

    let unsubMembers: (() => void) | undefined;
    let unsubStats: (() => void) | undefined;
    let unsubAdminSupport: (() => void) | undefined;
    let unsubAdminWallet: (() => void) | undefined;
    const unsubWalletSum = subscribeWalletSummary(uid, setWalletSummary);
    const unsubWalletTx = subscribeUserWalletTransactions(uid, setUserWalletTxs);
    const unsubMyReferrals = subscribeUserReferrals(uid, setMyReferrals);
    if (isAdminAccount) {
      unsubMembers = subscribeMembers(
        (cloudMembers) => setMembers(cloudMembers),
        (err) => {
          if (isTransientNetworkError(err)) {
            showToast('Connection interrupted — reconnecting...');
          } else {
            setSyncError(err);
          }
        }
      );

      unsubStats = subscribeProductStats(
        (statsMap) => setProductStats(statsMap),
        (err) => {
          if (isTransientNetworkError(err)) {
            showToast('Connection interrupted — reconnecting...');
          } else {
            setSyncError(err);
          }
        }
      );

      unsubAdminSupport = subscribeAdminSupportTickets(
        (ticketsList) => setAdminSupportTickets(ticketsList),
        (err) => {
          if (isTransientNetworkError(err)) {
            showToast('Connection interrupted — reconnecting...');
          } else {
            setSyncError(err);
          }
        }
      );

      unsubAdminWallet = subscribeAdminWalletTransactions(
        (txs) => setAdminWalletTxs(txs),
        (err) => {
          if (isTransientNetworkError(err)) {
            showToast('Connection interrupted — reconnecting...');
          }
        }
      );

      fetchAdminDeliverables()
        .then((map) => setAdminDeliverables(map))
        .catch((err) => {
          if (isTransientNetworkError(err)) {
            showToast('Could not load deliverables while offline.');
          } else {
            setSyncError(err as Error);
          }
        });
    } else {
      setMembers([]);
      setProductStats({});
      setAdminSupportTickets([]);
      setAdminWalletTxs([]);
    }

    return () => {
      unsubOrders();
      unsubWalletSum();
      unsubWalletTx();
      unsubMyReferrals();
      if (unsubMembers) unsubMembers();
      if (unsubStats) unsubStats();
      if (unsubAdminSupport) unsubAdminSupport();
      if (unsubAdminWallet) unsubAdminWallet();
    };
  }, [authReady, uid, isAdminAccount]);

  const savedTicketIdsKey = useMemo(
    () => savedSupportTicketIds.join(','),
    [savedSupportTicketIds]
  );

  useEffect(() => {
    if (!authReady) return;
    if (isAdminAccount) {
      setMySupportTickets([]);
      return;
    }
    const ids = savedTicketIdsKey ? savedTicketIdsKey.split(',') : [];
    const signedInUid = firebaseUser?.id || null;
    const unsub = subscribeMySupportTickets(ids, signedInUid, (tickets) => {
      setMySupportTickets(tickets);
    });
    return unsub;
  }, [authReady, isAdminAccount, firebaseUser?.id, savedTicketIdsKey]);

  // Auto-repair any existing approved orders whose items lack the latest product link
  useEffect(() => {
    if (!isAdminAccount || orders.length === 0) return;
    const staleApproved = orders.filter((order) => {
      if (order.status !== 'Verified / Approved') return false;
      const hasSyncableGap = order.items.some((item) => {
        const orderUrl = normalizeDownloadUrl(item.downloadUrl);
        const delivUrl = normalizeDownloadUrl(adminDeliverables[item.productId]);
        const matchedProd = products.find(
          (p) =>
            p.id === item.productId ||
            (item.fileName &&
              p.fileName.toLowerCase() === item.fileName.toLowerCase()) ||
            (item.title && p.title.toLowerCase() === item.title.toLowerCase())
        );
        const fallbackUrl = matchedProd
          ? normalizeDownloadUrl(adminDeliverables[matchedProd.id]) ||
            normalizeDownloadUrl(matchedProd.downloadUrl) ||
            normalizeDownloadUrl(matchedProd.noteBox) ||
            normalizeDownloadUrl(matchedProd.description)
          : '';
        const targetUrl = delivUrl || fallbackUrl;
        return Boolean(targetUrl) && orderUrl !== targetUrl;
      });
      if (!hasSyncableGap) return false;
      const syncKey = `${order.id}:${order.items
        .map(
          (i) =>
            `${i.productId}=${
              normalizeDownloadUrl(adminDeliverables[i.productId]) || ''
            }`
        )
        .join('|')}`;
      return !syncedApprovedOrdersRef.current.has(syncKey);
    });

    if (staleApproved.length === 0) return;
    staleApproved.forEach((order) => {
      const syncKey = `${order.id}:${order.items
        .map(
          (i) =>
            `${i.productId}=${
              normalizeDownloadUrl(adminDeliverables[i.productId]) || ''
            }`
        )
        .join('|')}`;
      syncedApprovedOrdersRef.current.add(syncKey);
      updateOrderStatusInFirestore(
        order,
        'Verified / Approved',
        adminDeliverables,
        products
      ).catch(() => {
        syncedApprovedOrdersRef.current.delete(syncKey);
      });
    });
  }, [isAdminAccount, orders, adminDeliverables, products]);

  const selectedProduct = useMemo(() => {
    const cleanId = (selectedProductId || '').trim();
    if (!cleanId) return null;
    return (
      products.find((p) => p.id.trim() === cleanId) ||
      (buyNowProduct && buyNowProduct.id.trim() === cleanId
        ? buyNowProduct
        : null)
    );
  }, [products, selectedProductId, buyNowProduct]);

  // Keep page title, OpenGraph, Twitter Card, and canonical URL synced with the active product
  useEffect(() => {
    const setMetaTag = (
      selector: string,
      attrName: 'name' | 'property',
      attrValue: string,
      content: string
    ) => {
      let el = document.head.querySelector(selector) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const base = resolvePublicSiteBaseUrl(referralSettings.publicSiteUrl).replace(
      /\/+$/,
      ''
    );
    const defaultImage = `${base}/og-image.jpg`;
    const brandName =
      !storeSettings.storeName || /asif\s*wingo/i.test(storeSettings.storeName)
        ? 'Expert Store'
        : storeSettings.storeName.trim();

    if (currentView === 'detail' && selectedProduct) {
      const priceLabel = selectedProduct.isFree
        ? 'FREE'
        : `₹${convertPkrToInr(
            selectedProduct.pricePkr,
            paymentSettings.pkrPerInrRate
          ).toLocaleString('en-IN')} INR`;
      const pageTitle = `${selectedProduct.title} (${priceLabel}) – ${brandName}`;
      const pageDesc = (
        selectedProduct.subtitle ||
        selectedProduct.description ||
        `Get ${selectedProduct.title} on ${brandName}.`
      ).slice(0, 160);
      const pageUrl = buildProductShareUrl({
        productId: selectedProduct.id,
        configuredSiteUrl: referralSettings.publicSiteUrl,
      });
      const rawImg = (selectedProduct.previewImage || '').trim();
      const pageImage = /^https?:\/\//i.test(rawImg)
        ? rawImg
        : rawImg.startsWith('/') && !rawImg.startsWith('//')
        ? `${base}${rawImg}`
        : defaultImage;

      document.title = pageTitle;
      setMetaTag('meta[name="description"]', 'name', 'description', pageDesc);
      setMetaTag('meta[property="og:type"]', 'property', 'og:type', 'product');
      setMetaTag('meta[property="og:title"]', 'property', 'og:title', pageTitle);
      setMetaTag(
        'meta[property="og:description"]',
        'property',
        'og:description',
        pageDesc
      );
      setMetaTag('meta[property="og:url"]', 'property', 'og:url', pageUrl);
      setMetaTag('meta[property="og:image"]', 'property', 'og:image', pageImage);
      setMetaTag(
        'meta[property="og:image:secure_url"]',
        'property',
        'og:image:secure_url',
        pageImage
      );
      setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', pageTitle);
      setMetaTag(
        'meta[name="twitter:description"]',
        'name',
        'twitter:description',
        pageDesc
      );
      setMetaTag(
        'meta[name="twitter:image"]',
        'name',
        'twitter:image',
        pageImage
      );
      const canonical = document.head.querySelector(
        'link[rel="canonical"]'
      ) as HTMLLinkElement | null;
      if (canonical) canonical.href = pageUrl;
    } else {
      const pageTitle = `${brandName} – HTML Tools, APKs & Color Prediction PDFs`;
      const pageDesc =
        'Explore Expert Store for verified Wingo HTML analyzers, Android APKs, strategy videos, and Color Prediction Analysis PDFs with instant access.';
      const pageUrl = `${base}/`;
      document.title = pageTitle;
      setMetaTag('meta[name="description"]', 'name', 'description', pageDesc);
      setMetaTag('meta[property="og:type"]', 'property', 'og:type', 'website');
      setMetaTag('meta[property="og:title"]', 'property', 'og:title', pageTitle);
      setMetaTag(
        'meta[property="og:description"]',
        'property',
        'og:description',
        pageDesc
      );
      setMetaTag('meta[property="og:url"]', 'property', 'og:url', pageUrl);
      setMetaTag(
        'meta[property="og:image"]',
        'property',
        'og:image',
        defaultImage
      );
      setMetaTag(
        'meta[property="og:image:secure_url"]',
        'property',
        'og:image:secure_url',
        defaultImage
      );
      setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', pageTitle);
      setMetaTag(
        'meta[name="twitter:description"]',
        'name',
        'twitter:description',
        pageDesc
      );
      setMetaTag(
        'meta[name="twitter:image"]',
        'name',
        'twitter:image',
        defaultImage
      );
      const canonical = document.head.querySelector(
        'link[rel="canonical"]'
      ) as HTMLLinkElement | null;
      if (canonical) canonical.href = pageUrl;
    }
  }, [
    currentView,
    selectedProduct,
    storeSettings.storeName,
    referralSettings.publicSiteUrl,
    paymentSettings.pkrPerInrRate,
  ]);

  // If a restored product ID no longer exists after hydration, return smoothly to catalog
  useEffect(() => {
    if (storeHydrated && currentView === 'detail' && !selectedProduct) {
      setCurrentView('catalog');
    }
  }, [storeHydrated, currentView, selectedProduct]);

  // Track product page views & unique visitors (never counted for admin browsing their own store)
  useEffect(() => {
    if (
      !storeHydrated ||
      !isCloudSeeded ||
      currentView !== 'detail' ||
      !selectedProduct?.id ||
      isAdminAccount
    ) {
      return;
    }
    const pid = selectedProduct.id;
    const now = Date.now();
    if (now - (lastViewTrackRef.current[pid] || 0) < 2000) {
      return;
    }
    lastViewTrackRef.current[pid] = now;
    const isUnique = markProductVisitedOnce(pid);
    void recordProductStat(pid, 'view', isUnique);
  }, [storeHydrated, isCloudSeeded, currentView, selectedProduct?.id, isAdminAccount]);

  const filteredProducts = useMemo(() => {
    const matched = products.filter((product) => {
      const matchesCategory =
        activeCategory === 'All Files' ||
        (activeCategory === 'HTML Hack' &&
          (product.format === 'HTML' ||
            /\.html?$/i.test(product.fileName || ''))) ||
        (activeCategory === 'Trick Videos' && product.format === 'VIDEO') ||
        (activeCategory === 'PDF Learning' &&
          (product.format === 'PDF' || product.format === 'TOOL'));

      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        product.title.toLowerCase().includes(q) ||
        product.subtitle.toLowerCase().includes(q) ||
        product.fileName.toLowerCase().includes(q) ||
        product.format.toLowerCase().includes(q) ||
        formatProductTypeLabel(product.format).toLowerCase().includes(q) ||
        (product.format === 'PDF' || product.format === 'TOOL'
          ? 'color prediction pdf'.includes(q)
          : false);

      const matchesFilter =
        sortOption === 'freeOnly'
          ? Boolean(product.isFree)
          : sortOption === 'saved'
          ? wishlistIds.includes(product.id)
          : true;

      return matchesCategory && matchesSearch && matchesFilter;
    });

    const sorted = [...matched];
    if (sortOption === 'priceLow') {
      sorted.sort((a, b) => (a.isFree ? 0 : a.pricePkr) - (b.isFree ? 0 : b.pricePkr));
    } else if (sortOption === 'priceHigh') {
      sorted.sort((a, b) => (b.isFree ? 0 : b.pricePkr) - (a.isFree ? 0 : a.pricePkr));
    } else if (sortOption === 'newest') {
      sorted.sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });
    }
    return sorted;
  }, [products, activeCategory, searchQuery, sortOption, wishlistIds]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const userOrders = useMemo(() => {
    const base = !user
      ? guestOrders
      : isAdminAccount
      ? orders.filter((o) => o.userId === user.id)
      : orders;
    if (trackedOrders.length === 0) return base;
    const seen = new Set(base.map((o) => o.id));
    const extras = trackedOrders.filter((o) => !seen.has(o.id));
    return extras.length > 0 ? [...extras, ...base] : base;
  }, [orders, guestOrders, trackedOrders, user, isAdminAccount]);

  const checkoutItems: OrderItem[] = useMemo(() => {
    if (checkoutMode === 'buyNow' && buyNowProduct) {
      const liveProduct =
        products.find((prod) => prod.id === buyNowProduct.id) || buyNowProduct;
      return [
        {
          productId: liveProduct.id,
          title: liveProduct.title,
          fileName: liveProduct.fileName,
          format: liveProduct.format,
          fileSize: liveProduct.fileSize,
          pricePkr: liveProduct.pricePkr,
          priceUsdt: liveProduct.priceUsdt,
          quantity: 1,
          downloadUrl: '',
        },
      ];
    }
    return cart
      .map((ci) => {
        const p = products.find((prod) => prod.id === ci.productId);
        if (!p) return null;
        return {
          productId: p.id,
          title: p.title,
          fileName: p.fileName,
          format: p.format,
          fileSize: p.fileSize,
          pricePkr: p.pricePkr,
          priceUsdt: p.priceUsdt,
          quantity: ci.quantity,
          downloadUrl: '',
        };
      })
      .filter((item): item is OrderItem => Boolean(item));
  }, [checkoutMode, buyNowProduct, cart, products]);

  const handleCopyText = async (text: string, label: string) => {
    const ok = await copyTextReliable(text);
    if (ok) {
      showToast(`${label} copied`);
    } else {
      showToast(`Copy: ${text}`);
    }
  };

  const handleViewProduct = (product: Product) => {
    if (isCloudSeeded && !isAdminAccount) {
      void recordProductStat(product.id, 'click', false);
    }
    navigateTo('detail', { productId: product.id });
  };

  const handleDownloadFree = (product: Product) => {
    if (isCloudSeeded && !isAdminAccount) {
      void recordProductStat(product.id, 'buyClick', false);
    }
    triggerFileDownload(product.fileName, product.downloadUrl, product.title);
    showToast(`Downloading ${product.fileName}`);
  };

  const handleAddToCart = (product: Product) => {
    if (isCloudSeeded && !isAdminAccount) {
      void recordProductStat(product.id, 'buyClick', false);
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { productId: product.id, quantity: 1 }];
    });
    showToast(`${product.title} added to cart`);
  };

  const handleUpdateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleBuyNow = (product: Product) => {
    if (isCloudSeeded && !isAdminAccount) {
      void recordProductStat(product.id, 'buyClick', false);
    }
    setBuyNowProduct(product);
    setCheckoutMode('buyNow');
    navigateTo('checkout', { productId: product.id });
  };

  const handleCartCheckout = () => {
    setCartOpen(false);
    setCheckoutMode('cart');
    navigateTo('checkout', { productId: null });
  };

  const handleSubmitOrder = async (payload: {
    buyerName: string;
    buyerContact: string;
    buyerEmail?: string;
    paymentMethod: PaymentMethod;
    amountPaid: string;
    transactionId: string;
    paymentScreenshotUrl?: string;
    totalPkr: number;
    totalUsdt: number;
    couponCode?: string;
    discountInr?: number;
    items: OrderItem[];
    referredByCode?: string;
    referredByUserId?: string;
  }) => {
    const buyerUid = user ? user.id : getOrCreateGuestId();
    const resolvedEmail = (payload.buyerEmail || user?.email || '').trim();
    const resolvedUsername = (user?.username || '').trim();

    setSubmittingOrder(true);
    try {
      const orderId = await createOrderInFirestore(buyerUid, {
        ...payload,
        buyerEmail: resolvedEmail || undefined,
        buyerUsername: resolvedUsername || undefined,
      });
      // Fire-and-forget server-side Gmail alert so the owner is notified immediately
      void sendOrderEmailAlert({
        orderId,
        buyerName: payload.buyerName,
        buyerContact: payload.buyerContact,
        buyerEmail: resolvedEmail || undefined,
        buyerType: user ? 'Member' : 'Guest',
        username: resolvedUsername || undefined,
        paymentMethod: payload.paymentMethod,
        amountPaid: payload.amountPaid,
        transactionId: payload.transactionId,
        totalPkr: payload.totalPkr,
        totalUsdt: payload.totalUsdt,
        pkrPerInrRate: paymentSettings.pkrPerInrRate,
        items: payload.items,
      });
      if (!user) {
        const localGuestOrder: Order = {
          id: orderId,
          userId: buyerUid,
          buyerName: payload.buyerName,
          buyerContact: payload.buyerContact,
          buyerEmail: resolvedEmail || undefined,
          paymentMethod: payload.paymentMethod,
          amountPaid: payload.amountPaid,
          transactionId: payload.transactionId,
          paymentScreenshotUrl: payload.paymentScreenshotUrl || undefined,
          totalPkr: payload.totalPkr,
          totalUsdt: payload.totalUsdt,
          couponCode: payload.couponCode || undefined,
          discountInr: payload.discountInr || undefined,
          items: payload.items.map((item) => ({ ...item, downloadUrl: '' })),
          status: 'Pending Verification',
          createdAt: new Date().toISOString(),
        };
        setGuestOrders(addGuestOrderLocally(localGuestOrder));
      }
      if (checkoutMode === 'cart') {
        setCart([]);
      }
      clearCheckoutDraft();
      setBuyNowProduct(null);
      navigateTo('orders');
      showToast(`Order ${orderId} submitted & saved in My Orders`);
    } catch (err) {
      if (isTransientNetworkError(err)) {
        showToast(
          'Connection unavailable. Check your internet and try submitting again.'
        );
      } else {
        setSyncError(err as Error);
      }
    } finally {
      setSubmittingOrder(false);
    }
  };

  const extractActionError = (err: unknown): string => {
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message) as { error?: string };
        if (parsed?.error) return parsed.error;
      } catch {
        // non-JSON message
      }
      return err.message;
    }
    return 'Action failed. Please check owner sign-in and try again.';
  };

  const handleSaveStoreSettings = async (next: StoreSettings) => {
    try {
      await saveStoreSettingsToFirestore(next);
      setStoreSettings(next);
      showToast('Store & support settings saved to cloud.');
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleSavePaymentSettings = async (next: PaymentSettings) => {
    try {
      await savePaymentSettingsToFirestore(next);
      setPaymentSettings(next);
      showToast('Payment accounts updated in cloud.');
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleSaveReferralSettings = async (next: ReferralSettings) => {
    try {
      await saveReferralSettingsToFirestore(next);
      setReferralSettings(next);
      showToast('Refer & Earn settings saved.');
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleSaveProduct = async (product: Product, isNew: boolean) => {
    const cleanUrl = normalizeDownloadUrl(product.downloadUrl);
    const normalizedProduct: Product = {
      ...product,
      downloadUrl: cleanUrl || product.downloadUrl.trim(),
    };
    try {
      if (!isCloudSeeded) {
        const nextList = isNew
          ? [...DEFAULT_PRODUCTS, normalizedProduct]
          : DEFAULT_PRODUCTS.map((p) =>
              p.id === normalizedProduct.id ? normalizedProduct : p
            );
        await seedDefaultStoreToFirestore(
          storeSettings,
          paymentSettings,
          nextList,
          true
        );
      } else {
        await saveProductToFirestore(normalizedProduct, isNew);
      }
      const nextDeliverables = {
        ...adminDeliverables,
        [normalizedProduct.id]: normalizedProduct.downloadUrl,
      };
      setAdminDeliverables(nextDeliverables);

      // Push updated link automatically onto any already-approved orders containing this product
      const approvedToSync = orders.filter(
        (o) =>
          o.status === 'Verified / Approved' &&
          o.items.some(
            (i) =>
              i.productId === normalizedProduct.id &&
              normalizeDownloadUrl(i.downloadUrl) !== cleanUrl
          )
      );
      if (approvedToSync.length > 0 && cleanUrl) {
        await Promise.all(
          approvedToSync.map((o) =>
            updateOrderStatusInFirestore(
              o,
              'Verified / Approved',
              nextDeliverables,
              products
            ).catch(() => undefined)
          )
        );
      }

      showToast(isNew ? 'Product added to live catalog.' : 'Product updated.');
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      if (!isCloudSeeded) {
        const remaining = DEFAULT_PRODUCTS.filter((p) => p.id !== productId);
        await seedDefaultStoreToFirestore(
          storeSettings,
          paymentSettings,
          remaining,
          true
        );
      } else {
        await deleteProductFromFirestore(productId);
      }
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      if (selectedProductId === productId) setSelectedProductId(null);
      if (buyNowProduct?.id === productId) setBuyNowProduct(null);
      showToast('Product deleted permanently.');
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleClearAllProducts = async () => {
    try {
      await clearAllProductsFromFirestore(storeSettings, paymentSettings);
      setCart([]);
      setSelectedProductId(null);
      setBuyNowProduct(null);
      showToast('All products cleared from live store.');
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleUpdateOrderStatus = async (
    order: Order,
    nextStatus: OrderStatus
  ) => {
    try {
      let walletDebited = false;
      if (
        nextStatus === 'Verified / Approved' &&
        order.paymentMethod === 'Wallet'
      ) {
        const orderInr = convertPkrToInr(
          order.totalPkr,
          paymentSettings.pkrPerInrRate
        );
        walletDebited = await debitWalletForApprovedOrder({
          order,
          amountInr: orderInr,
        });
      }
      await updateOrderStatusInFirestore(
        order,
        nextStatus,
        adminDeliverables,
        products
      );
      let bonusCredited = 0;
      if (
        nextStatus === 'Verified / Approved' &&
        order.referredByUserId &&
        !order.referralCredited
      ) {
        try {
          const orderInr = convertPkrToInr(
            order.totalPkr,
            paymentSettings.pkrPerInrRate
          );
          bonusCredited = await creditOrderReferralCommission({
            order,
            orderInr,
            commissionPercent: referralSettings.commissionPercent,
            programEnabled: referralSettings.enabled,
          });
        } catch {
          // Do not fail order approval if optional referral credit hits a transient error
        }
      }
      showToast(
        nextStatus === 'Verified / Approved'
          ? bonusCredited > 0
            ? `Order ${order.id} approved · ₹${bonusCredited} referral bonus credited!`
            : walletDebited
            ? `Order ${order.id} approved — wallet debited & link unlocked`
            : `Order ${order.id} approved — link unlocked`
          : `Order ${order.id} marked pending`
      );
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      await deleteOrderFromFirestore(orderId);
      showToast(`Order ${orderId} removed`);
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleSeedDefaultCatalog = async () => {
    try {
      await seedDefaultStoreToFirestore(
        storeSettings,
        paymentSettings,
        DEFAULT_PRODUCTS,
        true
      );
      const deliv = await fetchAdminDeliverables();
      setAdminDeliverables(deliv);
      showToast('Starter catalog published to live cloud!');
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleImportBackup = async (backup: StoreDataBackup) => {
    try {
      await seedDefaultStoreToFirestore(
        backup.storeSettings,
        backup.paymentSettings,
        backup.products,
        true
      );
      const deliv = await fetchAdminDeliverables();
      setAdminDeliverables(deliv);
      showToast('Backup restored to live cloud.');
    } catch (err) {
      showToast(extractActionError(err));
      throw err;
    }
  };

  const handleSignOut = async () => {
    clearMemberSession();
    setMemberUser(null);
    setOrders([]);
    setAdminUnlocked(false);
    if (auth.currentUser) {
      await signOut(auth).catch(() => undefined);
    }
    if (currentView === 'admin') setCurrentView('catalog');
    showToast('Signed out');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7FB] text-slate-900">
      <TopBarAndDrawer
        storeSettings={storeSettings}
        cartCount={cartCount}
        ordersCount={userOrders.length}
        supportUnreadCount={
          mySupportTickets.filter((t) => t.unreadByCustomer).length
        }
        currentView={currentView}
        user={user}
        isAdminAccount={isAdminAccount}
        adminUnlocked={adminUnlocked && isAdminAccount}
        drawerOpen={drawerOpen}
        onSetDrawerOpen={setDrawerOpen}
        onNavigate={(view) => {
          navigateTo(view);
        }}
        onOpenCart={() => setCartOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenSupport={() => {
          setSupportInitialOrderId(null);
          setSupportModalOpen(true);
        }}
        onRequestAdmin={() => setPasscodeModalOpen(true)}
        onLockAdmin={() => {
          setAdminUnlocked(false);
          if (currentView === 'admin') {
            setCurrentView('catalog');
          }
          showToast('Admin Mode locked');
        }}
      />

      <main className="flex-1">
        {(currentView === 'catalog' || currentView === 'detail') &&
          storeHydrated &&
          storeSettings.activityTickerEnabled !== false && (
            <RealActivityTicker
              products={products}
              activities={publicActivities}
              onOpenProduct={(productId) => {
                if (isCloudSeeded && !isAdminAccount) {
                  void recordProductStat(productId, 'click', false);
                }
                navigateTo('detail', { productId });
              }}
            />
          )}
        <div
          key={currentView}
          className="motion-safe:animate-[viewEnter_180ms_cubic-bezier(0.16,1,0.3,1)]"
        >
        {/* CATALOG VIEW */}
        {currentView === 'catalog' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5">
            {storeSettings.liveOfferEnabled &&
              storeSettings.liveOfferText.trim() && (
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B0720] via-[#1E114F] to-[#3B0F5C] border border-amber-300/45 text-white px-4 py-4 sm:px-5 sm:py-4.5 shadow-lg shadow-violet-950/25 flex items-center gap-3.5 sm:gap-4 ring-1 ring-inset ring-white/10">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/80 to-transparent"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full bg-amber-400/20 blur-3xl"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -left-10 -bottom-12 w-44 h-44 rounded-full bg-fuchsia-500/25 blur-3xl"
                  />
                  <div className="relative w-11 h-11 rounded-xl bg-gradient-to-br from-amber-300/30 via-amber-400/15 to-violet-500/20 border border-amber-300/45 flex items-center justify-center shrink-0 shadow-sm shadow-amber-500/20">
                    <Flame className="w-5 h-5 text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.65)]" />
                  </div>
                  <div className="relative min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-300">
                        Live Offer
                      </span>
                      <span
                        aria-hidden="true"
                        className="w-1 h-1 rounded-full bg-amber-200/70"
                      />
                      <span className="text-[11px] font-medium tracking-wide text-violet-200">
                        PDF · HTML Hack · Videos · Tricks
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] sm:text-[15px] font-semibold text-white leading-snug tracking-[0.005em] drop-shadow-xs">
                      {storeSettings.liveOfferText ===
                        'Launch Offer: Flat 20% OFF on Pro HTML Analyzers + 2 Free Starter Releases available now' ||
                      storeSettings.liveOfferText ===
                        'New Release: Updated Wingo & Trend Tools Live Now — Check Catalog' ||
                      storeSettings.liveOfferText ===
                        'New Release: Updated Color Prediction PDF & Wingo Files Live Now — Check Catalog'
                        ? 'Color Prediction ke har kism ke PDF, HTML Hack Files, Trick Videos aur bahut kuch — sab kuch aapko yahan milega!'
                        : storeSettings.liveOfferText}
                    </p>
                  </div>
                </div>
              )}

            {/* Filter & Search Toolbar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div
                className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1.5 px-0.5"
                role="tablist"
                aria-label="Filter files by category"
              >
                {CATEGORY_FILTERS.map((cat) => {
                  const isActive = activeCategory === cat;
                  const simpleStyle = isActive
                    ? 'bg-slate-900 text-white border border-slate-900 shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 hover:text-slate-900';

                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveCategory(cat)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 active:scale-[0.98] transition-all ${simpleStyle}`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
                <div className="relative flex-1 md:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search APK, HTML, Analysis PDF..."
                    aria-label="Search digital files"
                    className="w-full min-h-[42px] pl-10 pr-9 rounded-xl border border-slate-200 bg-white focus:border-violet-600 focus:outline-none text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={sortOption}
                  onChange={(e) =>
                    setSortOption(
                      e.target.value as
                        | 'newest'
                        | 'priceLow'
                        | 'priceHigh'
                        | 'freeOnly'
                        | 'saved'
                    )
                  }
                  aria-label="Sort or filter products"
                  className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white focus:border-violet-600 focus:outline-none text-xs font-semibold text-slate-700 shrink-0"
                >
                  <option value="newest">Newest</option>
                  <option value="priceLow">Price: Low–High</option>
                  <option value="priceHigh">Price: High–Low</option>
                  <option value="freeOnly">Free Only</option>
                  <option value="saved">
                    Saved{wishlistIds.length > 0 ? ` (${wishlistIds.length})` : ''}
                  </option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2 pt-0.5">
              <h1 className="font-display font-bold text-sm sm:text-base text-slate-900 leading-snug text-balance">
                <span className="text-violet-700 font-extrabold">Live Offer</span>{' '}
                <span className="text-slate-300 mx-1" aria-hidden="true">·</span>{' '}
                <span>Colour Prediction Mod</span>{' '}
                <span className="text-amber-700 font-bold">(20% OFF)</span>{' '}
                <span className="text-slate-300 mx-1" aria-hidden="true">·</span>{' '}
                <span>SureShot Hack</span>{' '}
                <span className="text-amber-700 font-bold">(20% OFF)</span>
              </h1>
              <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                {filteredProducts.length}{' '}
                {filteredProducts.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {!storeHydrated ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2.5 animate-pulse"
                  >
                    <div className="aspect-[4/3] rounded-xl bg-slate-100" />
                    <div className="h-3.5 w-2/3 rounded bg-slate-100" />
                    <div className="h-3 w-1/2 rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <p className="font-display font-semibold text-slate-800">
                  {products.length === 0
                    ? 'No products in store yet'
                    : 'No matching products found'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {products.length === 0
                    ? 'The store owner has not published any products right now.'
                    : 'Try clearing your search or switching back to All Files.'}
                </p>
                {products.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCategory('All Files');
                      setSearchQuery('');
                      setSortOption('newest');
                    }}
                    className="mt-4 min-h-[42px] px-4 rounded-xl bg-violet-700 text-white text-xs font-semibold"
                  >
                    Show All Files
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    storeAvatarUrl={
                      !storeSettings.avatarUrl ||
                      storeSettings.avatarUrl.includes(
                        'store_avatar_logo_1797327345079'
                      ) ||
                      storeSettings.avatarUrl.includes(
                        'expert_store_logo_1797351843141'
                      )
                        ? '/src/assets/images/expert_store_logo_badge_1797475663509.jpg'
                        : storeSettings.avatarUrl
                    }
                    pkrPerInrRate={paymentSettings.pkrPerInrRate}
                    isWishlisted={wishlistIds.includes(product.id)}
                    onToggleWishlist={handleToggleWishlist}
                    onViewProduct={handleViewProduct}
                    onDownloadFree={handleDownloadFree}
                    onAddToCart={handleAddToCart}
                    onShareProduct={(prod) => {
                      const shareRef = !isAdminAccount && user?.username ? user.username : null;
                      const url = buildProductShareUrl({
                        productId: prod.id,
                        configuredSiteUrl: referralSettings.publicSiteUrl,
                        referralCode: shareRef,
                      });
                      handleCopyText(url, 'Product link');
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* PRODUCT DETAIL VIEW */}
        {currentView === 'detail' && !storeHydrated && (
          <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse space-y-4">
              <div className="h-6 w-40 bg-slate-100 rounded" />
              <div className="aspect-[4/3] max-w-md bg-slate-100 rounded-xl" />
              <div className="h-5 w-2/3 bg-slate-100 rounded" />
            </div>
          </section>
        )}
        {currentView === 'detail' && selectedProduct && (
          <ProductDetailView
            product={selectedProduct}
            storeSettings={storeSettings}
            pkrPerInrRate={paymentSettings.pkrPerInrRate}
            publicSiteUrl={referralSettings.publicSiteUrl}
            shareReferralCode={
              !isAdminAccount && user?.username ? user.username : null
            }
            isWishlisted={wishlistIds.includes(selectedProduct.id)}
            onToggleWishlist={handleToggleWishlist}
            onBack={() => navigateTo('catalog')}
            onBuyNow={handleBuyNow}
            onAddToCart={handleAddToCart}
            onDownloadFree={handleDownloadFree}
            onCopyLink={handleCopyText}
          />
        )}

        {/* CHECKOUT VIEW */}
        {currentView === 'checkout' && !storeHydrated && checkoutItems.length === 0 ? (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse space-y-4">
              <div className="h-6 w-48 bg-slate-100 rounded" />
              <div className="h-44 bg-slate-100 rounded-xl" />
            </div>
          </section>
        ) : (
          currentView === 'checkout' && (
            <CheckoutView
              items={checkoutItems}
              paymentSettings={paymentSettings}
              user={user}
              walletBalanceInr={walletSummary.balanceInr}
              submitting={submittingOrder}
              onBack={() =>
                navigateTo(
                  checkoutMode === 'buyNow' && selectedProduct
                    ? 'detail'
                    : 'catalog'
                )
              }
              referral={activeReferral}
              onOpenAuth={() => setAuthModalOpen(true)}
              onCopyText={handleCopyText}
              onSubmitOrder={handleSubmitOrder}
            />
          )
        )}

        {/* MY ORDERS VIEW */}
        {currentView === 'orders' && (
          <OrdersView
            orders={userOrders}
            products={products}
            storeSettings={storeSettings}
            isGuest={!user}
            onBackToCatalog={() => navigateTo('catalog')}
            onDownloadItem={(item) => {
              triggerFileDownload(item.fileName, item.downloadUrl, item.title);
              showToast(`Opening ${item.title}`);
            }}
            onOrderFound={(found) => {
              setTrackedOrders((prev) => [
                found,
                ...prev.filter((o) => o.id !== found.id),
              ]);
              if (!user) {
                setGuestOrders(addGuestOrderLocally(found));
              }
              showToast(`Order ${found.id} loaded!`);
            }}
          />
        )}

        {/* WALLET & REFER & EARN VIEW */}
        {currentView === 'wallet' && (
          <WalletAndReferralView
            user={user}
            walletSummary={walletSummary}
            transactions={userWalletTxs}
            myReferrals={myReferrals}
            referralSettings={referralSettings}
            paymentSettings={paymentSettings}
            onBackToCatalog={() => navigateTo('catalog')}
            onOpenAuth={() => setAuthModalOpen(true)}
            onCopyText={handleCopyText}
            onNotify={showToast}
          />
        )}

        {/* PROFILE VIEW */}
        {currentView === 'profile' && (
          <ProfileView
            user={user}
            orders={userOrders}
            walletBalanceInr={walletSummary.balanceInr}
            commissionPercent={referralSettings.commissionPercent}
            pkrPerInrRate={paymentSettings.pkrPerInrRate}
            onBackToCatalog={() => navigateTo('catalog')}
            onOpenAuth={() => setAuthModalOpen(true)}
            onUpdateProfile={async (name, contact) => {
              if (!user) return;
              await updateUserProfileInFirestore(user.id, name, contact);
              const updatedUser = { ...user, name, contact };
              if (memberUser && memberUser.id === user.id) {
                setMemberUser(updatedUser);
                saveMemberSession(updatedUser);
              } else {
                setFirebaseUser(updatedUser);
              }
              showToast('Profile updated');
            }}
            onSignOut={handleSignOut}
            onGoToOrders={() => navigateTo('orders')}
            onGoToWallet={() => navigateTo('wallet')}
          />
        )}

        {/* ADMIN PANEL VIEW */}
        {currentView === 'admin' && !authReady && (
          <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse space-y-4">
              <div className="h-6 w-44 bg-slate-100 rounded" />
              <div className="h-40 bg-slate-100 rounded-xl" />
            </div>
          </section>
        )}
        {currentView === 'admin' && adminUnlocked && isAdminAccount && (
          <AdminPanel
            storeSettings={storeSettings}
            paymentSettings={paymentSettings}
            products={products}
            orders={orders}
            members={members}
            adminDeliverables={adminDeliverables}
            productStats={productStats}
            supportTickets={adminSupportTickets}
            referralSettings={referralSettings}
            walletTransactions={adminWalletTxs}
            isCloudSeeded={isCloudSeeded}
            onBackToCatalog={() => navigateTo('catalog')}
            onLockAdmin={() => {
              setAdminUnlocked(false);
              navigateTo('catalog');
              showToast('Admin Mode locked');
            }}
            onSaveStoreSettings={handleSaveStoreSettings}
            onSavePaymentSettings={handleSavePaymentSettings}
            onSaveReferralSettings={handleSaveReferralSettings}
            onSaveProduct={handleSaveProduct}
            onDeleteProduct={handleDeleteProduct}
            onClearAllProducts={handleClearAllProducts}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onDeleteOrder={handleDeleteOrder}
            onSeedDefaultCatalog={handleSeedDefaultCatalog}
            onImportBackup={handleImportBackup}
            onNotify={showToast}
          />
        )}
        </div>
      </main>

      <footer className="mt-10 border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p className="font-medium text-slate-700">
            {!storeSettings.storeName || /asif\s*wingo/i.test(storeSettings.storeName)
              ? 'Expert Store'
              : storeSettings.storeName}{' '}
            · Verified Digital Marketplace
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigateTo('orders')}
              className="hover:text-slate-900 transition-colors"
            >
              My Orders
            </button>
            <button
              type="button"
              onClick={() => navigateTo('wallet')}
              className="font-semibold text-emerald-700 hover:text-emerald-900 transition-colors"
            >
              Refer &amp; Earn
            </button>
            {isAdminAccount && (
              <button
                type="button"
                onClick={() =>
                  adminUnlocked
                    ? navigateTo('admin')
                    : setPasscodeModalOpen(true)
                }
                className="hover:text-slate-900 transition-colors"
              >
                {adminUnlocked ? 'Admin Panel' : 'Admin Mode'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSupportInitialOrderId(null);
                setSupportModalOpen(true);
              }}
              className="font-semibold text-violet-700 hover:text-violet-900 transition-colors"
            >
              Customer Support
            </button>
            <span>Telegram: {storeSettings.supportTelegramSupport || storeSettings.supportTelegram}</span>
          </div>
        </div>
      </footer>

      <CartDrawer
        open={cartOpen}
        cart={cart}
        products={products}
        pkrPerInrRate={paymentSettings.pkrPerInrRate}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onCheckout={handleCartCheckout}
      />

      <AuthModal
        open={authModalOpen}
        referral={activeReferral}
        onClose={() => setAuthModalOpen(false)}
        onOpenOwnerLogin={
          !isAdminAccount
            ? () => {
                setAuthModalOpen(false);
                setPasscodeModalOpen(true);
              }
            : undefined
        }
        onSuccess={(profile, mode) => {
          setMemberUser(profile);
          showToast(
            mode === 'signup'
              ? profile.referredByCode
                ? `Welcome @${profile.username}! Joined under @${profile.referredByCode}`
                : `Welcome @${profile.username}! Account created`
              : `Logged in as @${profile.username}`
          );
        }}
      />

      <PasscodeModal
        open={passcodeModalOpen}
        expectedPasscode={storeSettings.adminPasscode}
        currentEmail={firebaseEmail}
        isAdminAccount={isAdminAccount}
        onClose={() => setPasscodeModalOpen(false)}
        onSuccess={() => {
          setAdminUnlocked(true);
          setPasscodeModalOpen(false);
          navigateTo('admin');
          showToast('Admin / Edit Mode unlocked');
        }}
      />

      <EmailApproveModal
        orderId={emailApproveParams?.orderId || null}
        token={emailApproveParams?.token || null}
        orders={orders}
        members={members}
        isAdminAccount={isAdminAccount}
        onApprove={async (target) => {
          await handleUpdateOrderStatus(target, 'Verified / Approved');
        }}
        onOpenAdmin={() => {
          setEmailApproveParams(null);
          const cleanUrl = `${window.location.pathname}${window.location.hash}`;
          window.history.replaceState(null, '', cleanUrl || '/');
          setAdminUnlocked(true);
          navigateTo('admin');
        }}
        onClose={() => {
          setEmailApproveParams(null);
          const cleanUrl = `${window.location.pathname}${window.location.hash}`;
          window.history.replaceState(null, '', cleanUrl || '/');
        }}
      />

      <SupportModal
        open={supportModalOpen}
        storeSettings={storeSettings}
        user={user}
        orders={userOrders}
        tickets={mySupportTickets}
        initialOrderId={supportInitialOrderId}
        onClose={() => {
          setSupportModalOpen(false);
          setSupportInitialOrderId(null);
        }}
        onCreateTicket={async (payload) => {
          const senderUid = user?.id || getOrCreateGuestId();
          const created = await createSupportTicket({
            userId: senderUid,
            customerName: payload.customerName,
            customerContact: payload.customerContact,
            customerEmail: user?.email,
            customerUsername: user?.username,
            orderId: payload.orderId,
            subject: payload.subject,
            message: payload.message,
          });
          setSavedSupportTicketIds(saveSupportTicketId(created.id));
          return created;
        }}
        onNotify={showToast}
      />

      {currentView !== 'admin' && !supportModalOpen && !cartOpen && !authModalOpen && (
        <button
          type="button"
          onClick={() => {
            setSupportInitialOrderId(null);
            setSupportModalOpen(true);
          }}
          aria-label="Open Customer Support"
          className="fixed bottom-4 right-4 z-40 min-h-[48px] px-4 rounded-full bg-gradient-to-r from-[#1D1347] to-violet-700 hover:from-violet-800 hover:to-indigo-700 text-white shadow-lg shadow-violet-950/25 border border-white/15 flex items-center gap-2 text-xs sm:text-sm font-semibold active:scale-95 transition-all"
        >
          <span className="relative flex items-center justify-center">
            <Headphones className="w-4 h-4 text-amber-300" />
            {mySupportTickets.some((t) => t.unreadByCustomer) && (
              <span className="absolute -top-1.5 -right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-violet-900" />
            )}
          </span>
          <span>Support</span>
        </button>
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-medium shadow-lg flex items-center gap-2 max-w-[90vw] motion-safe:animate-[toastIn_180ms_cubic-bezier(0.16,1,0.3,1)]"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
