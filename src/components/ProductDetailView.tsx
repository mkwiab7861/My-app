import { TouchEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgePercent,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Download,
  ExternalLink,
  FileText,
  Flame,
  FlaskConical,
  Gift,
  Headphones,
  Heart,
  Image as ImageIcon,
  Info,
  Link2,
  Lock,
  Play,
  PlayCircle,
  Send,
  Share2,
  ShoppingCart,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { buildProductShareUrl } from '../services/walletStore';
import {
  convertPkrToInr,
  DEFAULT_DEPOSIT_INVITE_CODE,
  DEFAULT_REQUIRED_DEPOSIT_AMOUNT,
  DepositGateClaim,
  formatProductTypeLabel,
  getProductAgeInfo,
  Product,
  ReferralSettings,
  StoreSettings,
} from '../types/store';
import { resolveDemoVideo } from '../utils/demoVideo';
import { getProductHighlight } from '../utils/productHighlight';
import { ResilientImage } from './ResilientImage';

interface ProductDetailViewProps {
  product: Product;
  storeSettings: StoreSettings;
  pkrPerInrRate?: number;
  publicSiteUrl?: string;
  referralSettings?: ReferralSettings;
  shareReferralCode?: string | null;
  isWishlisted?: boolean;
  onToggleWishlist?: (productId: string) => void;
  onOpenReferral?: () => void;
  onBack: () => void;
  onBuyNow: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onDownloadFree: (product: Product) => void;
  onCopyLink?: (url: string, label: string) => void;
  demoStatus?: 'available' | 'active' | 'used';
  onStartDemo?: (product: Product) => void;
  depositClaim?: DepositGateClaim | null;
  onOpenDepositGate?: (product: Product) => void;
}

export function ProductDetailView({
  product,
  storeSettings,
  pkrPerInrRate,
  publicSiteUrl,
  referralSettings,
  shareReferralCode,
  isWishlisted = false,
  onToggleWishlist,
  onOpenReferral,
  onBack,
  onBuyNow,
  onAddToCart,
  onDownloadFree,
  onCopyLink,
  demoStatus = 'available',
  onStartDemo,
  depositClaim,
  onOpenDepositGate,
}: ProductDetailViewProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const productShareUrl = useMemo(
    () =>
      buildProductShareUrl({
        productId: product.id,
        configuredSiteUrl: publicSiteUrl,
        referralCode: shareReferralCode,
      }),
    [product.id, publicSiteUrl, shareReferralCode]
  );
  const shareText = `${product.title} — ${
    product.isFree
      ? 'FREE Download'
      : `₹${convertPkrToInr(product.pricePkr, pkrPerInrRate).toLocaleString('en-IN')} INR`
  } on Expert Store:\n${productShareUrl}`;
  const slides = useMemo(() => {
    const raw = [
      product.previewImage,
      ...(Array.isArray(product.thumbnails) ? product.thumbnails : []),
    ]
      .map((s) => (s || '').trim())
      .filter(Boolean);
    const unique: string[] = [];
    for (const url of raw) {
      if (!unique.includes(url)) unique.push(url);
    }
    return unique.length > 0 ? unique.slice(0, 3) : [''];
  }, [product.previewImage, product.thumbnails]);

  const demoVideo = useMemo(
    () => resolveDemoVideo(product.demoVideoUrl),
    [product.demoVideoUrl]
  );
  const [mediaMode, setMediaMode] = useState<'photos' | 'video'>('photos');
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [slideRatios, setSlideRatios] = useState<
    Record<number, 'portrait' | 'square' | 'landscape'>
  >({});
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setActiveSlideIdx(0);
    setSlideRatios({});
    setMediaMode('photos');
  }, [product.id, product.previewImage]);

  const safeIdx = activeSlideIdx < slides.length ? activeSlideIdx : 0;
  const activeOrientation = slideRatios[safeIdx] || 'landscape';
  const desktopAspectClass =
    activeOrientation === 'portrait'
      ? 'lg:aspect-[4/5] lg:max-h-[460px]'
      : activeOrientation === 'square'
      ? 'lg:aspect-square lg:max-h-[420px]'
      : 'lg:aspect-[4/3] lg:max-h-[420px]';

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (slides.length <= 1) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (slides.length <= 1 || touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 32) {
      setActiveSlideIdx((prev) =>
        delta < 0
          ? (prev + 1) % slides.length
          : (prev - 1 + slides.length) % slides.length
      );
    }
  };

  const toTelegramHref = (val: string) => {
    const trimmed = (val || '').trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://t.me/${trimmed.replace(/^@/, '')}`;
  };
  const telegramContactHref = toTelegramHref(storeSettings.supportTelegram);
  const telegramSupportHref = toTelegramHref(
    storeSettings.supportTelegramSupport || storeSettings.supportTelegram
  );

  return (
    <section className="max-w-6xl mx-auto px-3 sm:px-6 py-3 sm:py-6">
      {/* Compact Header Row: Back + Quiet Specs */}
      <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-4">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 rounded-xl px-2 -ml-2 hover:bg-white transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Catalog</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 font-mono truncate">
            <span className="font-semibold text-slate-700">
              {formatProductTypeLabel(product.format)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{product.fileSize}</span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden sm:inline text-emerald-700 font-medium">
              {product.deliveryNote}
            </span>
          </div>
          {onToggleWishlist && (
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label={isWishlisted ? 'Remove from saved' : 'Save product'}
              className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                isWishlisted
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-current' : ''}`} />
              <span>{isWishlisted ? 'Saved' : 'Save'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-6 lg:gap-8 items-start">
        {/* Left: Compact Preview on Mobile so Pay Button Stays Above the Fold */}
        <div className="lg:col-span-6 space-y-2.5 sm:space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-2 sm:p-3 shadow-xs space-y-2.5">
            {demoVideo && (
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setMediaMode('photos')}
                  className={`min-h-[34px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                    mediaMode === 'photos'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Photos ({slides.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMediaMode('video')}
                  className={`min-h-[34px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                    mediaMode === 'video'
                      ? 'btn-3d-dark text-cyan-200'
                      : 'text-teal-800 hover:bg-teal-50'
                  }`}
                >
                  <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Demo Video</span>
                </button>
              </div>
            )}

            {demoVideo && mediaMode === 'video' ? (
              <div className="space-y-2">
                <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-950 border border-slate-200">
                  {demoVideo.kind === 'iframe' ? (
                    <iframe
                      src={demoVideo.src}
                      title={`${product.title} demo video`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="w-full h-full border-0"
                    />
                  ) : demoVideo.kind === 'video' ? (
                    <video
                      src={demoVideo.src}
                      controls
                      preload="metadata"
                      playsInline
                      className="w-full h-full object-contain bg-slate-950"
                    />
                  ) : (
                    <div className="live-offer-surface relative w-full h-full flex flex-col items-center justify-center text-center px-5 gap-3 text-white">
                      <div className="w-12 h-12 rounded-2xl bg-cyan-400/20 border border-cyan-300/45 flex items-center justify-center text-cyan-200">
                        <Play className="w-6 h-6 fill-current" />
                      </div>
                      <div>
                        <p className="font-display font-bold text-sm sm:text-base">
                          {demoVideo.provider} Demo Available
                        </p>
                        <p className="text-xs text-cyan-100/80 mt-0.5">
                          Tap below to watch this product demo video
                        </p>
                      </div>
                      <a
                        href={demoVideo.openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-3d-teal min-h-[42px] px-5 rounded-xl text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                      >
                        <ExternalLink className="w-4 h-4 shrink-0" />
                        <span>Watch Demo on {demoVideo.provider}</span>
                      </a>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
                  <span className="font-medium text-teal-700 inline-flex items-center gap-1">
                    <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{demoVideo.provider} preview</span>
                  </span>
                  <a
                    href={demoVideo.openUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-teal-700 underline underline-offset-2"
                  >
                    <span>Open full video</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              </div>
            ) : (
              <>
                <div
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                  className={`relative w-full h-[200px] sm:h-[260px] lg:h-auto rounded-xl overflow-hidden bg-slate-900/5 transition-[aspect-ratio] duration-300 ${desktopAspectClass}`}
                >
                  {slides.map((src, idx) => {
                    const isCurrent = idx === safeIdx;
                    const isPrev =
                      slides.length > 1 &&
                      idx === (safeIdx - 1 + slides.length) % slides.length;
                    const slideMotion = isCurrent
                      ? 'opacity-100 translate-x-0 z-10'
                      : isPrev
                      ? 'opacity-0 -translate-x-full z-0 pointer-events-none'
                      : 'opacity-0 translate-x-full z-0 pointer-events-none';

                    return (
                      <div
                        key={`detail-slide-${idx}`}
                        className={`absolute inset-0 transition-all duration-300 ease-out will-change-transform ${slideMotion}`}
                      >
                        <ResilientImage
                          src={src}
                          alt={`${product.title} slide ${idx + 1}`}
                          format={product.format}
                          fallbackTitle={product.title}
                          fillBackdrop
                          onImageLoad={(w, h) => {
                            const orientation =
                              h > w * 1.12
                                ? 'portrait'
                                : Math.abs(w - h) <= Math.max(w, h) * 0.14
                                ? 'square'
                                : 'landscape';
                            setSlideRatios((prev) =>
                              prev[idx] === orientation
                                ? prev
                                : { ...prev, [idx]: orientation }
                            );
                          }}
                        />
                      </div>
                    );
                  })}
                  {(product.isFree || product.discountBadge) && (
                    <span
                      className={`absolute top-2.5 left-2.5 z-20 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-bold tracking-wide shadow-xs ${
                        product.isFree
                          ? 'bg-emerald-600 text-white'
                          : 'bg-orange-600 text-white'
                      }`}
                    >
                      {product.isFree ? 'FREE' : product.discountBadge}
                    </span>
                  )}

                  {demoVideo && (
                    <>
                      <a
                        href={demoVideo.openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open demo video for ${product.title}`}
                        title="Click image to open demo video"
                        className="absolute inset-0 z-10 cursor-pointer"
                      />
                      <a
                        href={demoVideo.openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1 rounded-md bg-slate-950/90 hover:bg-cyan-950 border border-cyan-400/60 text-cyan-200 px-2.5 py-1 text-[11px] font-bold shadow-md active:scale-95 transition-transform"
                        title="Open demo video"
                      >
                        <Play className="w-3 h-3 fill-current shrink-0" />
                        <span>Demo</span>
                      </a>
                      <a
                        href={demoVideo.openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="absolute bottom-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-xl bg-slate-950/88 hover:bg-slate-900 border border-cyan-400/50 text-cyan-200 px-3 py-1.5 text-xs font-bold shadow-lg active:scale-95 transition-transform"
                      >
                        <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                        <span>Watch Demo</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </>
                  )}

                  {slides.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSlideIdx(
                            (safeIdx - 1 + slides.length) % slides.length
                          )
                        }
                        aria-label="Previous slide"
                        className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-900/65 hover:bg-slate-900/85 text-white flex items-center justify-center backdrop-blur-xs transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSlideIdx((safeIdx + 1) % slides.length)
                        }
                        aria-label="Next slide"
                        className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-900/65 hover:bg-slate-900/85 text-white flex items-center justify-center backdrop-blur-xs transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <span className="absolute bottom-2 right-2 z-20 px-2 py-0.5 rounded-md bg-slate-900/70 text-white text-[10px] sm:text-[11px] font-mono tabular-nums">
                        {safeIdx + 1} / {slides.length}
                      </span>
                    </>
                  )}
                </div>

                {slides.length > 1 && (
                  <div className="grid grid-cols-3 gap-2">
                    {slides.map((thumb, idx) => {
                      const isSelected = safeIdx === idx;
                      return (
                        <button
                          key={`slide-${idx}`}
                          type="button"
                          onClick={() => setActiveSlideIdx(idx)}
                          aria-label={`Preview slide ${idx + 1}`}
                          className={`rounded-lg sm:rounded-xl overflow-hidden h-11 sm:h-16 lg:h-auto lg:aspect-[4/3] bg-slate-50 border-2 transition-all focus-visible:outline-2 focus-visible:outline-violet-600 ${
                            isSelected
                              ? 'border-violet-700 ring-2 ring-violet-700/20'
                              : 'border-slate-200 opacity-80 hover:opacity-100'
                          }`}
                        >
                          <ResilientImage
                            src={thumb}
                            alt={`${product.title} slide ${idx + 1}`}
                            format={product.format}
                            fillBackdrop
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* 3 Info Cards — Shown under preview on desktop, kept below CTA on mobile */}
          <div className="hidden lg:grid grid-cols-3 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
              <p className="text-[11px] font-medium text-slate-500">Format</p>
              <p className="mt-0.5 text-sm font-display font-bold text-slate-900">
                {formatProductTypeLabel(product.format)}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
              <p className="text-[11px] font-medium text-slate-500">
                Package Size
              </p>
              <p className="mt-0.5 text-sm font-display font-bold text-slate-900 tabular-nums">
                {product.fileSize}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
              <p className="text-[11px] font-medium text-slate-500">Delivery</p>
              <p className="mt-0.5 text-sm font-display font-bold text-emerald-700 truncate">
                {product.deliveryNote}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Title + Price + Immediate Pay/Download CTA Visible on Same Screen */}
        <div className="lg:col-span-6 space-y-3.5 sm:space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs">
            {/* Offer & VIP/HOT Line */}
            {(() => {
              const highlight = getProductHighlight(product);
              if (!highlight.isFeatured && !product.offerTag && !product.discountBadge) {
                return null;
              }
              return (
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold mb-1.5">
                  {highlight.isVip && (
                    <span className="vip-badge-3d inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-400/65 text-amber-200 text-[10px] font-extrabold tracking-wider">
                      <Crown className="w-3 h-3 text-amber-300 shrink-0" />
                      <span>VIP</span>
                    </span>
                  )}
                  {!highlight.isVip && highlight.isHotSale && (
                    <span className="hot-badge-3d hot-badge-pulse inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-white text-[10px] font-extrabold tracking-wider">
                      <Flame className="w-3 h-3 fill-current shrink-0" />
                      <span>HOT</span>
                    </span>
                  )}
                  {product.offerTag && (
                    <span className="text-teal-700">{product.offerTag}</span>
                  )}
                  {product.offerTag && product.discountBadge && (
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                  )}
                  {product.discountBadge && (
                    <span
                      className={
                        product.isFree ? 'text-emerald-600' : 'text-orange-600'
                      }
                    >
                      {product.discountBadge}
                    </span>
                  )}
                </div>
              );
            })()}

            <h1 className="font-display font-bold text-lg sm:text-[26px] text-slate-900 leading-snug text-balance">
              {product.title}
            </h1>

            {(() => {
              const ageInfo = getProductAgeInfo(product.createdAt);
              if (!ageInfo) return null;
              return (
                <div
                  className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-medium border ${
                    ageInfo.isToday
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : ageInfo.isFresh
                      ? 'bg-teal-50 border-teal-200 text-teal-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{ageInfo.detailLabel}</span>
                </div>
              );
            })()}

            {/* Price & Payment Options Summary with Animated Shimmer */}
            <div className="mt-3 sm:mt-4 rounded-xl border border-emerald-200/80 price-box-gleam px-3.5 py-2.5 sm:px-4 sm:py-3">
              {product.isFree ? (
                <div className="flex items-center gap-2">
                  <Sparkles className="price-sparkle-icon w-5 h-5 text-emerald-500 shrink-0" />
                  <span className="price-shimmer-free font-display font-extrabold text-2xl sm:text-3xl tabular-nums">
                    Free Download
                  </span>
                  <span className="text-xs sm:text-sm text-slate-500 tabular-nums">
                    ₹0 · $0.0
                  </span>
                </div>
              ) : (
                <div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <span className="price-shimmer-inr font-display font-extrabold text-3xl sm:text-4xl tracking-tight">
                        ₹{convertPkrToInr(product.pricePkr, pkrPerInrRate).toLocaleString('en-IN')}
                      </span>
                      <Sparkles className="price-sparkle-icon w-4 h-4 text-amber-500 shrink-0" />
                    </span>
                    {product.originalPricePkr &&
                      product.originalPricePkr > product.pricePkr && (
                        <span className="text-sm sm:text-base text-slate-400 line-through">
                          ₹{convertPkrToInr(product.originalPricePkr, pkrPerInrRate).toLocaleString('en-IN')}
                        </span>
                      )}
                    <span className="text-xs sm:text-sm font-mono font-semibold text-emerald-700">
                      INR
                    </span>
                    <span className="text-xs sm:text-sm font-mono font-semibold text-teal-700">
                      ${product.priceUsdt.toFixed(1)} USDT
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] sm:text-xs font-mono text-slate-500 tabular-nums">
                    ≈ Rs {Math.round(product.pricePkr).toLocaleString('en-PK')} PKR (Pakistani Rupees)
                  </p>
                  <p className="mt-1 text-xs text-slate-600 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-violet-700 shrink-0" />
                    <span>
                      Pay via <strong>NayaPay (PKR)</strong>, <strong>PhonePe (INR)</strong> or <strong>USDT</strong> · Instant TID verification
                    </span>
                  </p>
                  {storeSettings.bundleEnabled &&
                    (storeSettings.bundleDiscountPercent || 0) > 0 && (
                      <p className="mt-1.5 text-xs font-semibold text-teal-700 flex items-center gap-1.5">
                        <BadgePercent className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Bundle Deal: Buy {Math.max(2, storeSettings.bundleMinItems || 2)}+ paid items together &amp; save {storeSettings.bundleDiscountPercent}% OFF automatically
                        </span>
                      </p>
                    )}
                </div>
              )}
            </div>

            {/* Primary Action Buttons Immediately Above the Fold */}
            <div className="mt-3.5 sm:mt-4 flex flex-row gap-2">
              {product.isFree ? (
                <button
                  type="button"
                  onClick={() => onDownloadFree(product)}
                  className="w-full min-h-[48px] px-4 sm:px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-sm"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Download Free Now ({product.fileSize})</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onBuyNow(product)}
                    className="flex-1 min-h-[48px] px-4 sm:px-5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 active:scale-[0.98] transition-all shadow-sm"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      Pay &amp; Buy Now — ₹{convertPkrToInr(product.pricePkr, pkrPerInrRate).toLocaleString('en-IN')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToCart(product)}
                    aria-label="Add to Cart"
                    className="min-h-[48px] px-3.5 sm:px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-200 text-slate-800 hover:text-violet-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all shrink-0"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span className="hidden sm:inline">Add to Cart</span>
                    <span className="sm:hidden">Cart</span>
                  </button>
                </>
              )}
            </div>

            {onStartDemo && (
              <button
                type="button"
                onClick={() => onStartDemo(product)}
                className={`mt-2 w-full min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.99] transition-all ${
                  demoStatus === 'used'
                    ? 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
                    : demoStatus === 'active'
                    ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                    : 'bg-cyan-50 border-cyan-300 text-cyan-800 hover:bg-cyan-100'
                }`}
              >
                {demoStatus === 'used' ? (
                  <>
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Demo Already Used · View Summary</span>
                  </>
                ) : demoStatus === 'active' ? (
                  <>
                    <FlaskConical className="w-4 h-4 shrink-0" />
                    <span>Resume Active 1-Time Demo Test</span>
                  </>
                ) : (
                  <>
                    <FlaskConical className="w-4 h-4 shrink-0" />
                    <span>Try Free 1-Time Demo Test (3 Min · 4 Wins)</span>
                  </>
                )}
              </button>
            )}

            {product.depositGateEnabled && onOpenDepositGate && (
              <div className="mt-2.5 rounded-xl border border-amber-300 bg-gradient-to-br from-amber-50/90 to-orange-50/80 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                    {depositClaim?.status === 'VERIFIED' ? (
                      <Unlock className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Gift className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span>
                      {depositClaim?.status === 'VERIFIED'
                        ? 'Invite Verified · Product Unlocked'
                        : depositClaim?.status === 'PENDING_VERIFICATION'
                        ? 'Verification Pending (Locked)'
                        : depositClaim?.status === 'REJECTED'
                        ? 'Verification Rejected · Re-submit'
                        : 'Unlock / Buy via Invite Deposit'}
                    </span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-[10px] font-mono font-bold text-amber-800 shrink-0">
                    {product.depositInviteCode || DEFAULT_DEPOSIT_INVITE_CODE}
                  </span>
                </div>
                <p className="text-[11px] text-amber-950/85 leading-snug">
                  1. Register via invite · 2. Deposit{' '}
                  <strong>
                    {(
                      product.requiredDepositAmount ||
                      DEFAULT_REQUIRED_DEPOSIT_AMOUNT
                    ).toLocaleString('en-US')}
                  </strong>{' '}
                  · 3. Verify &amp; open product.{' '}
                  <span className="text-amber-900/75">
                    (رجسٹر کریں ← ڈپازٹ ← تصدیق کے بعد ان لاک)
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {depositClaim?.status === 'VERIFIED' &&
                    depositClaim.unlockedDownloadUrl && (
                      <a
                        href={depositClaim.unlockedDownloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>Open Unlocked Product</span>
                      </a>
                    )}
                  <button
                    type="button"
                    onClick={() => onOpenDepositGate(product)}
                    className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs ${
                      depositClaim?.status === 'VERIFIED'
                        ? 'bg-slate-900 hover:bg-slate-800 text-white'
                        : depositClaim?.status === 'PENDING_VERIFICATION'
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : depositClaim?.status === 'REJECTED'
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950'
                    }`}
                  >
                    <Gift className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {depositClaim?.status === 'VERIFIED'
                        ? 'View Verification Status'
                        : depositClaim?.status === 'PENDING_VERIFICATION'
                        ? 'Check Pending Status'
                        : depositClaim?.status === 'REJECTED'
                        ? 'Re-submit Deposit Proof'
                        : 'Unlock / Buy via Invite'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* File Details, How-to-Pay Steps & Description Below CTA */}
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
              {!product.isFree && (
                <p className="text-xs text-slate-500 leading-relaxed">
                  How to pay: Tap <strong>Pay &amp; Buy Now</strong> above → choose NayaPay (Pakistan · Auto PKR), PhonePe QR (Indian · INR), or USDT (All World) → submit Transaction ID (TID) to unlock instant access.
                </p>
              )}

              <div className="flex items-center gap-2 text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{product.fileName}</span>
              </div>

              {product.description && (
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {product.description}
                </p>
              )}

              {product.noteBox && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-violet-700 mt-0.5 shrink-0" />
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {product.noteBox}
                  </p>
                </div>
              )}

              {product.bonusNote && (
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3 flex items-start gap-2.5">
                  <BadgePercent className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  <p className="text-xs sm:text-sm text-emerald-900 leading-relaxed">
                    {product.bonusNote}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Mobile 3 Info Cards */}
          <div className="grid grid-cols-3 gap-2 lg:hidden">
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 text-center">
              <p className="text-[11px] font-medium text-slate-500">Format</p>
              <p className="mt-0.5 text-xs font-display font-bold text-slate-900">
                {formatProductTypeLabel(product.format)}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 text-center">
              <p className="text-[11px] font-medium text-slate-500">Size</p>
              <p className="mt-0.5 text-xs font-display font-bold text-slate-900 tabular-nums">
                {product.fileSize}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 text-center">
              <p className="text-[11px] font-medium text-slate-500">Delivery</p>
              <p className="mt-0.5 text-xs font-display font-bold text-emerald-700 truncate">
                {product.deliveryNote}
              </p>
            </div>
          </div>

          {/* Share Product Link Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                  <Link2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display font-semibold text-sm text-slate-900">
                    Share Product Link
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate">
                    Direct share link for this product
                  </p>
                </div>
              </div>
              {shareReferralCode && (
                <span
                  title={shareReferralCode}
                  className="text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md shrink-0 max-w-[140px] truncate"
                >
                  UID: {shareReferralCode.slice(0, 10)}…
                </span>
              )}
            </div>

            {!product.isFree && referralSettings?.rewardEnabled !== false && (
              <div className="rounded-xl bg-slate-950 text-white border border-amber-400/30 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-medium leading-snug text-slate-200">
                  <strong className="text-amber-300">Get This Predictor FREE:</strong>{' '}
                  Invite {referralSettings?.rewardRequiredInvites || 5} friends &amp; when{' '}
                  {referralSettings?.rewardRequiredBuyers || 2} buy, it unlocks free in My Orders!
                </p>
                {onOpenReferral && (
                  <button
                    type="button"
                    onClick={onOpenReferral}
                    className="min-h-[30px] px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-extrabold shrink-0"
                  >
                    My Link
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={productShareUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Direct product share link"
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-[11px] sm:text-xs font-mono text-slate-700"
              />
              <button
                type="button"
                onClick={() => {
                  if (onCopyLink) {
                    onCopyLink(productShareUrl, 'Product link');
                  } else if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(productShareUrl);
                  }
                  setLinkCopied(true);
                  window.setTimeout(() => setLinkCopied(false), 1800);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                {linkCopied ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{linkCopied ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>WhatsApp</span>
              </a>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(
                  productShareUrl
                )}&text=${encodeURIComponent(
                  `${product.title} — Expert Store`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>Telegram</span>
              </a>
            </div>
          </div>

          {/* Customer Support Section */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
            <h2 className="font-display font-semibold text-sm text-slate-900">
              Customer Support & Password Help
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Need help with installation, file password, or fast TID verification? Reach out directly:
            </p>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={telegramContactHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Telegram Contact ({storeSettings.supportTelegram})
                </span>
              </a>
              <a
                href={telegramSupportHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3 rounded-xl bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Headphones className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Telegram Support (
                  {storeSettings.supportTelegramSupport ||
                    storeSettings.supportTelegram}
                  )
                </span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
