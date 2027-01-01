import { PaymentSettings, Product, StoreSettings } from '../types/store';

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'Expert Store',
  avatarUrl: '/src/assets/images/expert_store_logo_badge_1797475663509.jpg',
  liveOfferEnabled: true,
  liveOfferText:
    'Color Prediction ke har kism ke PDF, HTML Hack Files, Trick Videos aur bahut kuch — sab kuch aapko yahan milega!',
  liveOfferEndsAt: '',
  bundleEnabled: false,
  bundleMinItems: 2,
  bundleDiscountPercent: 15,
  activityTickerEnabled: true,
  supportPhone: '',
  supportTelegram: '@AsifWingoExpert',
  supportTelegramSupport: '@WinGoProAdmin',
  adminPasscode: '1234',
};

export const LEGACY_SUPPORT_TELEGRAM_HANDLES = [
  '@asifwingosupport',
  'asifwingosupport',
  'https://t.me/asifwingosupport',
];

export const DEFAULT_PHONEPE_QR_PATH =
  '/assets/aistudio/phonepe_qr_rohit_clean.png';

export const LEGACY_PHONEPE_QR_PATHS = [
  '/assets/aistudio/Screenshot_20261217-181211_432c5b83.jpg',
  '/assets/aistudio/phonepe_qr_koderma_clean.png',
];

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  nayapayTitle: 'Muhammad Asif',
  nayapayNumber: '0300-1234567',
  nayapayQrUrl: '',
  phonepeTitle: 'Rohit Pandit (PhonePe UPI)',
  phonepeUpiId: '7256944037-3@ybl',
  phonepeQrUrl: DEFAULT_PHONEPE_QR_PATH,
  pkrPerInrRate: 3.25,
  pkrPerUsdtRate: 278,
  usdtAddress: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
  usdtNetwork: 'TRC20 / BEP20',
  usdtQrUrl: '',
};

export const PRESET_IMAGES = [
  {
    label: 'Wingo Analyzer UI',
    url: '/src/assets/images/product_wingo_analyzer_1797327345178.jpg',
  },
  {
    label: 'Android APK Suite',
    url: '/src/assets/images/product_apk_suite_1797327347120.jpg',
  },
  {
    label: 'Video Masterclass',
    url: '/src/assets/images/product_video_masterclass_1797327346803.jpg',
  },
  {
    label: 'Trend Calculator',
    url: '/src/assets/images/product_trend_calculator_1797327347661.jpg',
  },
  {
    label: 'Signal Toolkit',
    url: '/src/assets/images/product_signal_toolkit_1797327348056.jpg',
  },
];

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'prod-wingo-analyzer-pro',
    brandPrefix: 'AWE',
    format: 'HTML',
    fileSize: '461 KB',
    fileName: 'WINGO_ANALYZER_PRO.html',
    title: 'Wingo Analyzer Pro Edition',
    subtitle: 'Password ke liye DM karein · Single-file offline web panel',
    description:
      'Complete standalone HTML dashboard built for rapid pattern tracking, period history comparison, and clean 1-minute / 3-minute session logs directly inside any mobile browser.',
    isFree: false,
    pricePkr: 500,
    originalPricePkr: 650,
    priceUsdt: 1.8,
    discountBadge: '20% OFF',
    offerTag: 'Launch Offer',
    deliveryNote: 'Direct Verified',
    noteBox: 'Password ke liye order approve hone ke baad Telegram par DM karein.',
    bonusNote:
      'Includes 5% reseller cashback on 3+ bundle orders & free minor patch updates.',
    previewImage: '/src/assets/images/product_wingo_analyzer_1797327345178.jpg',
    thumbnails: [
      '/src/assets/images/product_wingo_analyzer_1797327345178.jpg',
      '/src/assets/images/product_trend_calculator_1797327347661.jpg',
      '/src/assets/images/product_signal_toolkit_1797327348056.jpg',
    ],
    downloadUrl: '#download-wingo-analyzer-pro',
    createdAt: '2026-12-01T10:00:00Z',
  },
  {
    id: 'prod-apk-utility-free',
    brandPrefix: 'AWE',
    format: 'APK',
    fileSize: '8.4 MB',
    fileName: 'AWE_STARTER_HELPER.apk',
    title: 'Wingo Pattern Tracker APK',
    subtitle: 'Free community edition · Android 9+ compatible',
    description:
      'Lightweight mobile companion app featuring clean session note-taking, quick probability ratios, and dark/light viewing modes with zero ads.',
    isFree: true,
    pricePkr: 0,
    priceUsdt: 0,
    discountBadge: 'FREE',
    offerTag: 'Free Release',
    deliveryNote: 'Instant Access',
    noteBox: 'Enable "Install from Unknown Sources" in Android settings before opening the APK.',
    bonusNote: 'Free forever for all store visitors — share with your group.',
    previewImage: '/src/assets/images/product_apk_suite_1797327347120.jpg',
    thumbnails: [
      '/src/assets/images/product_apk_suite_1797327347120.jpg',
      '/src/assets/images/product_signal_toolkit_1797327348056.jpg',
      '/src/assets/images/product_wingo_analyzer_1797327345178.jpg',
    ],
    downloadUrl: '#download-apk-starter',
    createdAt: '2026-12-02T10:00:00Z',
  },
  {
    id: 'prod-video-masterclass',
    brandPrefix: 'AWE',
    format: 'VIDEO',
    fileSize: '142 MB',
    fileName: 'BANKROLL_DISCIPLINE_HD.mp4',
    title: '3-Step Trend & Risk Masterclass',
    subtitle: 'Urdu/Hindi full HD breakdown · 28 min step-by-step guide',
    description:
      'Detailed screen-recorded walkthrough explaining streak reversals, stop-loss boundaries, 3-level capital split rules, and real chart reading mistakes to avoid.',
    isFree: false,
    pricePkr: 800,
    originalPricePkr: 1000,
    priceUsdt: 2.9,
    discountBadge: '20% OFF',
    offerTag: 'Launch Offer',
    deliveryNote: 'Direct Verified',
    noteBox: 'Works on all Android, iPhone, and desktop media players without extra codecs.',
    bonusNote: 'Includes downloadable PDF cheat-sheet inside the verified order link.',
    previewImage: '/src/assets/images/product_video_masterclass_1797327346803.jpg',
    thumbnails: [
      '/src/assets/images/product_video_masterclass_1797327346803.jpg',
      '/src/assets/images/product_wingo_analyzer_1797327345178.jpg',
      '/src/assets/images/product_trend_calculator_1797327347661.jpg',
    ],
    downloadUrl: '#download-video-masterclass',
    createdAt: '2026-12-03T10:00:00Z',
  },
  {
    id: 'prod-trend-calculator-tool',
    brandPrefix: 'AWE',
    format: 'PDF',
    fileSize: '318 KB',
    fileName: 'COLOR_PREDICTION_ANALYSIS.pdf',
    title: 'Color Prediction Analysis PDF',
    subtitle: 'Instant recovery & trend guide · Offline Color Prediction PDF',
    description:
      'Complete Color Prediction Analysis PDF covering 2x, 2.5x, and 3x stage planning, period trend reading, and bankroll discipline so you never miscalculate mid-round.',
    isFree: true,
    pricePkr: 0,
    priceUsdt: 0,
    discountBadge: 'FREE',
    offerTag: 'Analysis PDF',
    deliveryNote: 'Instant Access',
    noteBox: 'Open directly in any mobile PDF viewer or browser — works completely offline.',
    bonusNote: 'Free Color Prediction PDF released by Expert Store.',
    previewImage: '/src/assets/images/product_trend_calculator_1797327347661.jpg',
    thumbnails: [
      '/src/assets/images/product_trend_calculator_1797327347661.jpg',
      '/src/assets/images/product_wingo_analyzer_1797327345178.jpg',
      '/src/assets/images/product_apk_suite_1797327347120.jpg',
    ],
    downloadUrl: '#download-stage-calc',
    createdAt: '2026-12-04T10:00:00Z',
  },
  {
    id: 'prod-vip-apk-bot',
    brandPrefix: 'AWE',
    format: 'APK',
    fileSize: '12.6 MB',
    fileName: 'WINGO_SIGNAL_HUB_PRO.apk',
    title: 'Signal Hub Pro Android APK',
    subtitle: 'Password ke liye DM karein · Built-in alert overlay',
    description:
      'Premium Android APK packed with dual-server period sync, sound alerts for streak triggers, and clean floating mini-panel support for multitasking.',
    isFree: false,
    pricePkr: 1200,
    originalPricePkr: 1500,
    priceUsdt: 4.3,
    discountBadge: '20% OFF',
    offerTag: 'Best Seller',
    deliveryNote: 'Direct Verified',
    noteBox: 'Activation key is sent on Telegram immediately after TID approval.',
    bonusNote: 'Resellers get 15% discount on bulk license requests.',
    previewImage: '/src/assets/images/product_signal_toolkit_1797327348056.jpg',
    thumbnails: [
      '/src/assets/images/product_signal_toolkit_1797327348056.jpg',
      '/src/assets/images/product_apk_suite_1797327347120.jpg',
      '/src/assets/images/product_trend_calculator_1797327347661.jpg',
    ],
    downloadUrl: '#download-signal-hub-pro',
    createdAt: '2026-12-05T10:00:00Z',
  },
  {
    id: 'prod-html-matrix-sheet',
    brandPrefix: 'AWE',
    format: 'HTML',
    fileSize: '524 KB',
    fileName: 'BIG_SMALL_MATRIX_V4.html',
    title: 'Big/Small Heat Matrix Panel',
    subtitle: 'Mobile-first responsive HTML chart & color cycle logger',
    description:
      'Visual 50-round grid tracker showing Big/Small and Red/Green/Violet heat distribution at a glance with automatic streak counters.',
    isFree: false,
    pricePkr: 450,
    originalPricePkr: 600,
    priceUsdt: 1.6,
    discountBadge: '25% OFF',
    offerTag: 'Launch Offer',
    deliveryNote: 'Direct Verified',
    noteBox: 'Save to your phone home screen for an app-like full-screen experience.',
    bonusNote: 'Free theme switch (Clean Light & High Contrast) built in.',
    previewImage: '/src/assets/images/product_wingo_analyzer_1797327345178.jpg',
    thumbnails: [
      '/src/assets/images/product_wingo_analyzer_1797327345178.jpg',
      '/src/assets/images/product_signal_toolkit_1797327348056.jpg',
      '/src/assets/images/product_video_masterclass_1797327346803.jpg',
    ],
    downloadUrl: '#download-big-small-matrix',
    createdAt: '2026-12-06T10:00:00Z',
  },
];
