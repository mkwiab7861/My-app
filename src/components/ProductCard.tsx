import { memo, TouchEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Download, Eye, Heart, Share2, ShoppingCart } from 'lucide-react';
import {
  convertPkrToInr,
  formatProductTypeLabel,
  getProductAgeInfo,
  Product,
} from '../types/store';
import { ResilientImage } from './ResilientImage';

interface ProductCardProps {
  product: Product;
  storeAvatarUrl?: string;
  pkrPerInrRate?: number;
  isWishlisted?: boolean;
  onToggleWishlist?: (productId: string) => void;
  onViewProduct: (product: Product) => void;
  onDownloadFree: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onShareProduct?: (product: Product) => void;
}

export const ProductCard = memo(function ProductCard({
  product,
  storeAvatarUrl,
  pkrPerInrRate,
  isWishlisted = false,
  onToggleWishlist,
  onViewProduct,
  onDownloadFree,
  onAddToCart,
  onShareProduct,
}: ProductCardProps) {
  const showBadge = product.isFree ? 'FREE' : product.discountBadge;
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
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  const safeIdx = slideIdx < slides.length ? slideIdx : 0;

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (slides.length <= 1) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
    swipedRef.current = false;
    setPaused(true);
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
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

  return (
    <article
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col overflow-hidden"
    >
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
                  : 'text-slate-400 hover:bg-violet-50 hover:text-violet-700'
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

      {/* Sliding Preview Image */}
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
              className={`absolute inset-0 transition-all duration-500 ease-out will-change-transform ${slideMotion}`}
            >
              <ResilientImage
                src={src}
                alt={`${product.title} preview ${idx + 1}`}
                format={product.format}
                fallbackTitle={product.title}
                fillBackdrop
                imgClassName="group-hover:scale-[1.02] transition-transform duration-200"
              />
            </div>
          );
        })}

        {showBadge && (
          <span
            className={`absolute top-2 right-2 z-20 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-bold tracking-wide shadow-xs ${
              product.isFree
                ? 'bg-emerald-600 text-white'
                : 'bg-orange-600 text-white'
            }`}
          >
            {showBadge}
          </span>
        )}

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
          <p className="mt-1 text-[11px] font-semibold text-orange-600 line-clamp-1">
            {product.offerTag}
          </p>
        )}

        {ageInfo && (
          <p
            title={ageInfo.detailLabel}
            className={`mt-1 inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-medium leading-tight ${
              ageInfo.isToday
                ? 'text-emerald-700'
                : ageInfo.isFresh
                ? 'text-violet-700'
                : 'text-slate-500'
            }`}
          >
            <Clock className="w-3 h-3 shrink-0" />
            <span className="truncate">{ageInfo.badgeLabel}</span>
          </p>
        )}

        {/* Pricing Row */}
        <div className="mt-auto pt-2 sm:pt-3">
          {product.isFree ? (
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm sm:text-base font-display font-extrabold text-emerald-600 tracking-wide">
                FREE
              </span>
            </div>
          ) : (
            <div className="space-y-0.5 tabular-nums">
              <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                {product.originalPricePkr &&
                  product.originalPricePkr > product.pricePkr && (
                    <span className="text-[11px] sm:text-xs text-slate-400 line-through">
                      ₹{convertPkrToInr(product.originalPricePkr, pkrPerInrRate).toLocaleString('en-IN')}
                    </span>
                  )}
                <span className="text-sm sm:text-base font-display font-extrabold text-emerald-600">
                  ₹{convertPkrToInr(product.pricePkr, pkrPerInrRate).toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] sm:text-xs font-mono font-medium text-slate-500">
                  ${product.priceUsdt.toFixed(1)} USDT
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] font-mono text-slate-400 leading-tight">
                ≈ Rs {Math.round(product.pricePkr).toLocaleString('en-PK')} PKR
              </p>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-2.5 sm:mt-3 flex items-center gap-1.5 sm:gap-2">
          {product.isFree ? (
            <button
              type="button"
              onClick={() => onDownloadFree(product)}
              className="w-full min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-600"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Download Free</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onViewProduct(product)}
                className="flex-1 min-h-[40px] sm:min-h-[44px] px-2 sm:px-4 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-violet-600"
              >
                <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>View</span>
              </button>
              <button
                type="button"
                onClick={() => onAddToCart(product)}
                aria-label={`Add ${product.title} to cart`}
                className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-violet-50 hover:border-violet-200 text-violet-700 flex items-center justify-center active:scale-95 transition-all shrink-0 focus-visible:outline-2 focus-visible:outline-violet-600"
              >
                <ShoppingCart className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
});
