import { TouchEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgePercent,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Headphones,
  Info,
  Phone,
  Send,
  ShoppingCart,
} from 'lucide-react';
import {
  formatProductTypeLabel,
  Product,
  StoreSettings,
} from '../types/store';
import { ResilientImage } from './ResilientImage';

interface ProductDetailViewProps {
  product: Product;
  storeSettings: StoreSettings;
  onBack: () => void;
  onBuyNow: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onDownloadFree: (product: Product) => void;
  onCopyText: (text: string, label: string) => void;
}

export function ProductDetailView({
  product,
  storeSettings,
  onBack,
  onBuyNow,
  onAddToCart,
  onDownloadFree,
  onCopyText,
}: ProductDetailViewProps) {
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

  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [slideRatios, setSlideRatios] = useState<
    Record<number, 'portrait' | 'square' | 'landscape'>
  >({});
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setActiveSlideIdx(0);
    setSlideRatios({});
  }, [product.id, product.previewImage]);

  const safeIdx = activeSlideIdx < slides.length ? activeSlideIdx : 0;
  const activeOrientation = slideRatios[safeIdx] || 'landscape';
  const frameAspectClass =
    activeOrientation === 'portrait'
      ? 'aspect-[4/5] max-h-[520px]'
      : activeOrientation === 'square'
      ? 'aspect-square max-h-[460px]'
      : 'aspect-[4/3] max-h-[440px]';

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
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5 rounded-xl px-2 -ml-2 hover:bg-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Catalog</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left: Main Preview + Slide Controls + Thumbnails */}
        <div className="lg:col-span-6 space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-xs">
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className={`relative w-full rounded-xl overflow-hidden bg-slate-900/5 transition-[aspect-ratio] duration-300 ${frameAspectClass}`}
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
                  className={`absolute top-3 left-3 z-20 px-2.5 py-1 rounded-md text-xs font-bold tracking-wide shadow-xs ${
                    product.isFree
                      ? 'bg-emerald-600 text-white'
                      : 'bg-orange-600 text-white'
                  }`}
                >
                  {product.isFree ? 'FREE' : product.discountBadge}
                </span>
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
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-900/65 hover:bg-slate-900/85 text-white flex items-center justify-center backdrop-blur-xs transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIdx((safeIdx + 1) % slides.length)
                    }
                    aria-label="Next slide"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-900/65 hover:bg-slate-900/85 text-white flex items-center justify-center backdrop-blur-xs transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <span className="absolute bottom-2.5 right-2.5 z-20 px-2 py-0.5 rounded-md bg-slate-900/70 text-white text-[11px] font-mono tabular-nums">
                    {safeIdx + 1} / {slides.length}
                  </span>
                </>
              )}
            </div>

            {slides.length > 1 && (
              <div className="grid grid-cols-3 gap-2.5 mt-3">
                {slides.map((thumb, idx) => {
                  const isSelected = safeIdx === idx;
                  return (
                    <button
                      key={`slide-${idx}`}
                      type="button"
                      onClick={() => setActiveSlideIdx(idx)}
                      aria-label={`Preview slide ${idx + 1}`}
                      className={`rounded-xl overflow-hidden aspect-[4/3] bg-slate-50 border-2 transition-all focus-visible:outline-2 focus-visible:outline-violet-600 ${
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
          </div>

          {/* 3 Info Cards Side by Side */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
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

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
            {/* Offer Tag */}
            {(product.offerTag || product.discountBadge) && (
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold mb-2">
                {product.offerTag && (
                  <span className="text-violet-700">{product.offerTag}</span>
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
            )}

            <h1 className="font-display font-bold text-2xl sm:text-[26px] text-slate-900 leading-tight text-balance">
              {product.title}
            </h1>

            {/* Exact File Name */}
            <div className="mt-2.5 flex items-center gap-2 text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="truncate">{product.fileName}</span>
            </div>

            {/* Price Block */}
            <div className="mt-5 pb-5 border-b border-slate-100">
              {product.isFree ? (
                <div className="flex items-baseline gap-2.5">
                  <span className="font-display font-extrabold text-3xl text-emerald-600 tabular-nums">
                    Free Download
                  </span>
                  <span className="text-sm text-slate-500 tabular-nums">
                    Rs 0 · $0.0 USDT
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
                  <span className="font-display font-extrabold text-3xl text-slate-900">
                    Rs {product.pricePkr.toLocaleString()}
                  </span>
                  {product.originalPricePkr &&
                    product.originalPricePkr > product.pricePkr && (
                      <span className="text-base text-slate-400 line-through">
                        Rs {product.originalPricePkr.toLocaleString()}
                      </span>
                    )}
                  <span className="text-sm font-mono font-semibold text-violet-700">
                    ${product.priceUsdt.toFixed(1)} USDT
                  </span>
                </div>
              )}
            </div>

            {/* Description */}
            <p className="mt-4 text-sm text-slate-600 leading-relaxed">
              {product.description}
            </p>

            {/* Optional Note Box */}
            {product.noteBox && (
              <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-violet-700 mt-0.5 shrink-0" />
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {product.noteBox}
                </p>
              </div>
            )}

            {/* Reseller / Cashback / Bonus Info Banner */}
            {product.bonusNote && (
              <div className="mt-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3.5 flex items-start gap-2.5">
                <BadgePercent className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                <p className="text-xs sm:text-sm text-emerald-900 leading-relaxed">
                  {product.bonusNote}
                </p>
              </div>
            )}

            {/* Primary Action Buttons */}
            <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
              {product.isFree ? (
                <button
                  type="button"
                  onClick={() => onDownloadFree(product)}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-sm"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Download Free Now ({product.fileSize})</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onBuyNow(product)}
                    className="flex-1 min-h-[48px] px-5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-sm"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      Buy Now — Rs {product.pricePkr.toLocaleString()} / $
                      {product.priceUsdt.toFixed(1)} USDT
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToCart(product)}
                    className="min-h-[48px] px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-200 text-slate-800 hover:text-violet-800 text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all shrink-0"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>Add to Cart</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Customer Support Section */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <h2 className="font-display font-semibold text-sm text-slate-900">
              Customer Support & Password Help
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Need help with installation, file password, or fast TID verification? Reach out directly:
            </p>

            <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2">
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
              <button
                type="button"
                onClick={() =>
                  onCopyText(storeSettings.supportPhone, 'Support Phone')
                }
                className="min-h-[44px] px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span className="truncate">{storeSettings.supportPhone}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
