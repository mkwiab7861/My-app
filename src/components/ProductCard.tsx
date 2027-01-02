import { memo, TouchEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Crown,
  Download,
  Eye,
  Flame,
  FlaskConical,
  Gift,
  Heart,
  Lock,
  Play,
  Share2,
  ShoppingCart,
  Sparkles,
  Unlock,
} from 'lucide-react';
import {
  convertPkrToInr,
  DepositGateStatus,
  formatProductTypeLabel,
  getProductAgeInfo,
  Product,
} from '../types/store';
import { resolveDemoVideo } from '../utils/demoVideo';
import { getProductHighlight } from '../utils/productHighlight';
import { ResilientImage } from './ResilientImage';

interface ProductCardProps {
  product: Product;
  storeAvatarUrl?: string;
  pkrPerInrRate?: number;
  priority?: boolean;
  recentVerifiedCount?: number;
  isWishlisted?: boolean;
  onToggleWishlist?: (productId: string) => void;
  onViewProduct: (product: Product) => void;
  onDownloadFree: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onShareProduct?: (product: Product) => void;
  demoMode?: boolean;
  demoStatus?: 'available' | 'active' | 'used';
  demoWinsShown?: number;
  onStartDemo?: (product: Product) => void;
  depositClaimStatus?: DepositGateStatus;
  onOpenDepositGate?: (product: Product) => void;
}

export const ProductCard = memo(function ProductCard({
  product,
  storeAvatarUrl,
  pkrPerInrRate,
  priority = false,
  recentVerifiedCount = 0,
  isWishlisted = false,
  onToggleWishlist,
  onViewProduct,
  onDownloadFree,
  onAddToCart,
  onShareProduct,
  demoMode = false,
  demoStatus = 'available',
  demoWinsShown = 0,
  onStartDemo,
  depositClaimStatus,
  onOpenDepositGate,
}: ProductCardProps) {
  const showBadge = product.isFree ? 'FREE' : product.discountBadge;
  const highlight = useMemo(
    () => getProductHighlight(product, recentVerifiedCount),
    [product, recentVerifiedCount]
  );
  const demoVideo = useMemo(
    () => resolveDemoVideo(product.demoVideoUrl),
    [product.demoVideoUrl]
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const ageInfo = useMemo(
    () => getProductAgeInfo(product.createdAt),
    [product.createdAt]
  );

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

  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const swipedRef = useRef(false);

  useEffect(() => {
    setSlideIdx(0);
  }, [product.id, slides.length]);

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 3400);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  const safeIdx = slideIdx < slides.length ? slideIdx : 0;

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (slides.length <= 1) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
    swipedRef.current = false;
    setPaused(true);
  };

  const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
    if (slides.length <= 1 || touchStartX.current === null) {
      setPaused(false);
      return;
    }
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 32) {
      swipedRef.current = true;
      setSlideIdx((prev) =>
        delta < 0
          ? (prev + 1) % slides.length
          : (prev - 1 + slides.length) % slides.length
      );
    }
    setTimeout(() => {
      setPaused(false);
    }, 1800);
  };

  const cardFrameClass = highlight.isVip
    ? 'card-vip-frame hover:-translate-y-1'
    : highlight.isHotSale
    ? 'card-hot-frame hover:-translate-y-1'
    : 'border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_6px_16px_-8px_rgba(15,23,42,0.12)] hover:shadow-[0_12px_26px_-10px_rgba(13,148,136,0.22),0_4px_10px_-4px_rgba(15,23,42,0.1)] hover:border-teal-300/70 hover:-translate-y-0.5';

  return (
    <article
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`card-perf relative bg-white rounded-2xl border transition-[box-shadow,border-color,transform] duration-200 flex flex-col overflow-hidden ${cardFrameClass}`}
    >
      {highlight.isFeatured && (
        <div
          aria-hidden="true"
          className={`h-[3px] w-full shrink-0 ${
            highlight.isVip
              ? 'bg-gradient-to-r from-slate-900 via-amber-400 to-slate-900'
              : 'bg-gradient-to-r from-orange-500 via-red-500 to-amber-400'
          }`}
        />
      )}
      {/* Top unboxed compact metadata row */}
      <div className="px-2.5 sm:px-3.5 pt-2.5 sm:pt-3 pb-1.5 sm:pb-2 flex items-center gap-1.5 text-[10px] sm:text-xs font-mono text-slate-500 tabular-nums min-w-0">
        {storeAvatarUrl && (
          <div className="w-4 h-4 rounded-full overflow-hidden bg-slate-200 shrink-0">
            <ResilientImage
              src={storeAvatarUrl}
              alt={product.brandPrefix}
              className="w-full h-full object-cover"
              fallbackTitle={product.brandPrefix.slice(0, 2)}
            />
          </div>
        )}
        <span className="font-semibold text-slate-700 truncate max-w-[44px] sm:max-w-none">
          {product.brandPrefix}
        </span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">{formatProductTypeLabel(product.format)}</span>
        <span aria-hidden="true">·</span>
        <span className="truncate">{product.fileSize}</span>
        <div className="ml-auto flex items-center gap-0.5 -mr-1 shrink-0">
          {onToggleWishlist && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleWishlist(product.id);
              }}
              aria-label={isWishlisted ? `Remove ${product.title} from saved` : `Save ${product.title}`}
              title={isWishlisted ? 'Saved' : 'Save'}
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                isWishlisted
                  ? 'bg-rose-50 text-rose-600'
                  : 'text-slate-400 hover:bg-rose-50 hover:text-rose-500'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-current' : ''}`} />
            </button>
          )}
          {onShareProduct && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onShareProduct(product);
                setCopiedLink(true);
                window.setTimeout(() => setCopiedLink(false), 1600);
              }}
              aria-label={`Copy share link for ${product.title}`}
              title="Copy product link"
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                copiedLink
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-400 hover:bg-teal-50 hover:text-teal-700'
              }`}
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Sliding Preview Image (directly opens demo video link when available) */}
      {demoVideo ? (
        <a
          href={demoVideo.openUrl}
          target="_blank"
          rel="noopener noreferrer"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={(e) => {
            if (swipedRef.current) {
              swipedRef.current = false;
              e.preventDefault();
            }
          }}
          aria-label={`Watch demo video for ${product.title}`}
          title="Click to open demo video"
          className="relative mx-2 sm:mx-3.5 rounded-xl overflow-hidden bg-slate-900/5 aspect-[5/4] block group cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-600"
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
                key={`${product.id}-slide-${idx}`}
                className={`absolute inset-0 transition-[opacity,transform] duration-400 ease-out ${slideMotion}`}
              >
                <ResilientImage
                  src={src}
                  alt={`${product.title} preview ${idx + 1}`}
                  format={product.format}
                  fallbackTitle={product.title}
                  fillBackdrop={isCurrent}
                  eager={priority && idx === 0}
                  imgClassName="group-hover:scale-[1.02] transition-transform duration-200"
                />
              </div>
            );
          })}

          <span
            className="absolute top-2 left-2 z-20 inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md bg-slate-950/90 hover:bg-cyan-950 border border-cyan-400/60 text-cyan-200 text-[10px] sm:text-[11px] font-bold tracking-wide shadow-sm"
            title="Watch demo video"
          >
            <Play className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-current shrink-0" />
            <span>Demo</span>
          </span>

          {product.isFree ? (
            <span className="absolute top-2 right-2 z-20 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-bold tracking-wide shadow-xs bg-emerald-600 text-white">
              FREE
            </span>
          ) : highlight.isVip ? (
            <span className="vip-badge-3d overflow-hidden absolute top-2 right-2 z-20 inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md border border-amber-400/65 text-amber-200 text-[10px] sm:text-[11px] font-extrabold tracking-wider">
              <Crown className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0 text-amber-300" />
              <span>VIP</span>
            </span>
          ) : highlight.isHotSale ? (
            <span className="hot-badge-3d hot-badge-pulse absolute top-2 right-2 z-20 inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-white text-[10px] sm:text-[11px] font-extrabold tracking-wider">
              <Flame className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-current shrink-0" />
              <span>HOT</span>
            </span>
          ) : showBadge ? (
            <span className="absolute top-2 right-2 z-20 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-bold tracking-wide shadow-xs bg-amber-500 text-white">
              {showBadge}
            </span>
          ) : null}

          {slides.length > 1 && (
            <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-slate-900/45 backdrop-blur-xs">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Show slide ${idx + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setPaused(true);
                    setSlideIdx(idx);
                  }}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === safeIdx ? 'w-3.5 bg-white' : 'w-1.5 bg-white/60'
                  }`}
                />
              ))}
            </div>
          )}
        </a>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={() => {
            if (swipedRef.current) {
              swipedRef.current = false;
              return;
            }
            onViewProduct(product);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onViewProduct(product);
            }
          }}
          aria-label={`View ${product.title}`}
          className="relative mx-2 sm:mx-3.5 rounded-xl overflow-hidden bg-slate-900/5 aspect-[5/4] block group cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-600"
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
                key={`${product.id}-slide-${idx}`}
                className={`absolute inset-0 transition-[opacity,transform] duration-400 ease-out ${slideMotion}`}
              >
                <ResilientImage
                  src={src}
                  alt={`${product.title} preview ${idx + 1}`}
                  format={product.format}
                  fallbackTitle={product.title}
                  fillBackdrop={isCurrent}
                  eager={priority && idx === 0}
                  imgClassName="group-hover:scale-[1.02] transition-transform duration-200"
                />
              </div>
            );
          })}

          {product.isFree ? (
            <span className="absolute top-2 right-2 z-20 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-bold tracking-wide shadow-xs bg-emerald-600 text-white">
              FREE
            </span>
          ) : highlight.isVip ? (
            <span className="vip-badge-3d overflow-hidden absolute top-2 right-2 z-20 inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md border border-amber-400/65 text-amber-200 text-[10px] sm:text-[11px] font-extrabold tracking-wider">
              <Crown className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0 text-amber-300" />
              <span>VIP</span>
            </span>
          ) : highlight.isHotSale ? (
            <span className="hot-badge-3d hot-badge-pulse absolute top-2 right-2 z-20 inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-white text-[10px] sm:text-[11px] font-extrabold tracking-wider">
              <Flame className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-current shrink-0" />
              <span>HOT</span>
            </span>
          ) : showBadge ? (
            <span className="absolute top-2 right-2 z-20 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-bold tracking-wide shadow-xs bg-amber-500 text-white">
              {showBadge}
            </span>
          ) : null}

          {slides.length > 1 && (
            <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-slate-900/45 backdrop-blur-xs">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Show slide ${idx + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPaused(true);
                    setSlideIdx(idx);
                  }}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === safeIdx ? 'w-3.5 bg-white' : 'w-1.5 bg-white/60'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Compact Card Body */}
      <div className="p-2.5 sm:p-4 flex-1 flex flex-col">
        <button
          type="button"
          onClick={() => onViewProduct(product)}
          className="text-left focus-visible:outline-2 focus-visible:outline-violet-600 rounded"
        >
          <h3 className="font-display font-bold text-xs sm:text-[15px] text-slate-900 leading-snug line-clamp-1 uppercase">
            {product.title}
          </h3>
        </button>

        <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-slate-500 line-clamp-1 min-h-[1rem] sm:min-h-[1.25rem]">
          {product.subtitle}
        </p>

        {!product.isFree && product.offerTag && (
          <p className="mt-1 text-[11px] font-semibold text-amber-600 line-clamp-1">
            {product.offerTag}
          </p>
        )}

        {highlight.isRecentSeller ? (
          <p className="mt-1 inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-orange-600 leading-tight">
            <Flame className="w-3 h-3 fill-current shrink-0" />
            <span className="truncate">Selling now · Verified order</span>
          </p>
        ) : ageInfo ? (
          <p
            title={ageInfo.detailLabel}
            className={`mt-1 inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-medium leading-tight ${
              ageInfo.isToday
                ? 'text-emerald-700'
                : ageInfo.isFresh
                ? 'text-teal-700'
                : 'text-slate-500'
            }`}
          >
            <Clock className="w-3 h-3 shrink-0" />
            <span className="truncate">{ageInfo.badgeLabel}</span>
          </p>
        ) : null}

        {/* Pricing Row with Smooth Shimmer */}
        <div className="mt-auto pt-2 sm:pt-3">
          {product.isFree ? (
            <div className="inline-flex items-center gap-1">
              <Sparkles className="price-sparkle-icon w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="price-shimmer-free text-sm sm:text-base font-display font-extrabold tracking-wide">
                FREE
              </span>
            </div>
          ) : (
            <div className="space-y-0.5 tabular-nums">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                {product.originalPricePkr &&
                  product.originalPricePkr > product.pricePkr && (
                    <span className="text-[11px] sm:text-xs text-slate-400 line-through">
                      ₹{convertPkrToInr(product.originalPricePkr, pkrPerInrRate).toLocaleString('en-IN')}
                    </span>
                  )}
                <span className="inline-flex items-center gap-0.5">
                  <span className="price-shimmer-inr text-[15px] sm:text-[17px] font-display font-extrabold tracking-tight">
                    ₹{convertPkrToInr(product.pricePkr, pkrPerInrRate).toLocaleString('en-IN')}
                  </span>
                  <Sparkles className="price-sparkle-icon w-3 h-3 text-amber-500 shrink-0" />
                </span>
                <span className="text-[10px] sm:text-xs font-mono font-semibold text-slate-500">
                  ${product.priceUsdt.toFixed(1)}
                </span>
                {highlight.isFeatured && product.discountBadge && (
                  <span className="text-[10px] font-bold text-orange-600">
                    {product.discountBadge}
                  </span>
                )}
              </div>
              <p className="text-[10px] sm:text-[11px] font-mono text-slate-400 leading-tight">
                ≈ Rs {Math.round(product.pricePkr).toLocaleString('en-PK')} PKR
              </p>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-2.5 sm:mt-3 flex items-center gap-1.5 sm:gap-2">
          {demoMode && onStartDemo ? (
            demoStatus === 'used' ? (
              <button
                type="button"
                onClick={() => onViewProduct(product)}
                className="w-full min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Demo Used ({demoWinsShown}/4) · Buy
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onStartDemo(product)}
                className={`w-full min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3.5 rounded-xl text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform whitespace-nowrap shadow-sm ${
                  demoStatus === 'active'
                    ? 'bg-gradient-to-r from-amber-600 to-orange-500 hover:from-amber-500 hover:to-orange-400'
                    : 'bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500'
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>
                  {demoStatus === 'active'
                    ? `Resume Demo (${demoWinsShown}/4)`
                    : 'Start Demo Test'}
                </span>
              </button>
            )
          ) : product.isFree ? (
            <button
              type="button"
              onClick={() => onDownloadFree(product)}
              className="btn-3d-emerald w-full min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-4 rounded-xl text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:translate-y-[1px] active:scale-[0.98] transition-transform duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-600"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Download Free</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onViewProduct(product)}
                className={`${
                  highlight.isVip
                    ? 'btn-3d-dark text-amber-200 border border-amber-400/40'
                    : 'btn-3d-teal text-white'
                } flex-1 min-h-[40px] sm:min-h-[44px] px-2 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:translate-y-[1px] active:scale-[0.98] transition-transform duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-teal-600`}
              >
                {highlight.isVip ? (
                  <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-amber-300" />
                ) : highlight.isHotSale ? (
                  <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                ) : (
                  <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                )}
                <span>{highlight.isVip ? 'View VIP' : highlight.isHotSale ? 'Grab Now' : 'View'}</span>
              </button>
              <button
                type="button"
                onClick={() => onAddToCart(product)}
                aria-label={`Add ${product.title} to cart`}
                className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-900 hover:border-slate-900 hover:text-cyan-300 text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.05)] flex items-center justify-center active:translate-y-[1px] active:scale-95 transition-[background-color,border-color,color,transform] duration-150 shrink-0 focus-visible:outline-2 focus-visible:outline-teal-600"
              >
                <ShoppingCart className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {!demoMode && product.depositGateEnabled && onOpenDepositGate && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDepositGate(product);
            }}
            className={`mt-1.5 w-full min-h-[34px] px-2.5 rounded-xl border text-[10px] sm:text-[11px] font-bold flex items-center justify-center gap-1 active:scale-[0.98] transition-all whitespace-nowrap ${
              depositClaimStatus === 'VERIFIED'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                : depositClaimStatus === 'PENDING_VERIFICATION'
                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                : depositClaimStatus === 'REJECTED'
                ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                : 'bg-gradient-to-r from-amber-50 to-orange-50 border-amber-300 text-amber-900 hover:from-amber-100 hover:to-orange-100'
            }`}
          >
            {depositClaimStatus === 'VERIFIED' ? (
              <>
                <Unlock className="w-3 h-3 shrink-0" />
                <span>Unlocked · Open</span>
              </>
            ) : depositClaimStatus === 'PENDING_VERIFICATION' ? (
              <>
                <Clock className="w-3 h-3 shrink-0" />
                <span>Pending Verify</span>
              </>
            ) : depositClaimStatus === 'REJECTED' ? (
              <>
                <Gift className="w-3 h-3 shrink-0" />
                <span>Rejected · Retry</span>
              </>
            ) : (
              <>
                <Gift className="w-3 h-3 shrink-0" />
                <span>Unlock / Buy via Invite</span>
              </>
            )}
          </button>
        )}
      </div>
    </article>
  );
});
