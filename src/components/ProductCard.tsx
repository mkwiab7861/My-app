import { Download, Eye, ShoppingCart } from 'lucide-react';
import { Product } from '../types/store';
import { ResilientImage } from './ResilientImage';

interface ProductCardProps {
  product: Product;
  onViewProduct: (product: Product) => void;
  onDownloadFree: (product: Product) => void;
  onAddToCart: (product: Product) => void;
}

export function ProductCard({
  product,
  onViewProduct,
  onDownloadFree,
  onAddToCart,
}: ProductCardProps) {
  const showBadge = product.isFree ? 'FREE' : product.discountBadge;

  return (
    <article className="bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col overflow-hidden">
      {/* Top unboxed metadata line */}
      <div className="px-4 pt-3.5 pb-2 flex items-center gap-1.5 text-xs font-mono text-slate-500 tabular-nums">
        <span className="font-semibold text-slate-700">{product.brandPrefix}</span>
        <span aria-hidden="true">·</span>
        <span>{product.format}</span>
        <span aria-hidden="true">·</span>
        <span>{product.fileSize}</span>
      </div>

      {/* Preview Image */}
      <button
        type="button"
        onClick={() => onViewProduct(product)}
        className="relative mx-4 rounded-xl overflow-hidden bg-slate-100 aspect-[4/3] block group focus-visible:outline-2 focus-visible:outline-violet-600"
      >
        <ResilientImage
          src={product.previewImage}
          alt={product.title}
          format={product.format}
          fallbackTitle={product.title}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
        />
        {showBadge && (
          <span
            className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide shadow-xs ${
              product.isFree
                ? 'bg-emerald-600 text-white'
                : 'bg-orange-600 text-white'
            }`}
          >
            {showBadge}
          </span>
        )}
      </button>

      {/* Content */}
      <div className="p-4 flex-1 flex flex-col">
        <button
          type="button"
          onClick={() => onViewProduct(product)}
          className="text-left focus-visible:outline-2 focus-visible:outline-violet-600 rounded"
        >
          <h3 className="font-display font-semibold text-base text-slate-900 leading-snug line-clamp-1">
            {product.title}
          </h3>
        </button>

        <p className="mt-1 text-xs sm:text-sm text-slate-500 line-clamp-2 min-h-[2.25rem]">
          {product.subtitle}
        </p>

        {/* Pricing & Offer Row */}
        <div className="mt-3 pt-3 border-t border-slate-100">
          {product.offerTag && (
            <p className="text-[11px] font-semibold text-violet-700 mb-1">
              {product.offerTag}
            </p>
          )}

          {product.isFree ? (
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-display font-bold text-emerald-600 tabular-nums">
                Free
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                Rs 0 / $0.0 USDT
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
              {product.originalPricePkr &&
                product.originalPricePkr > product.pricePkr && (
                  <span className="text-xs text-slate-400 line-through">
                    Rs {product.originalPricePkr.toLocaleString()}
                  </span>
                )}
              <span className="text-lg font-display font-bold text-slate-900">
                Rs {product.pricePkr.toLocaleString()}
              </span>
              <span className="text-xs font-mono font-medium text-slate-500">
                ${product.priceUsdt.toFixed(1)} USDT
              </span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-3.5 flex items-center gap-2">
          {product.isFree ? (
            <button
              type="button"
              onClick={() => onDownloadFree(product)}
              className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-600"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download Free</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onViewProduct(product)}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-violet-600"
              >
                <Eye className="w-4 h-4 shrink-0" />
                <span>View</span>
              </button>
              <button
                type="button"
                onClick={() => onAddToCart(product)}
                aria-label={`Add ${product.title} to cart`}
                className="min-w-[44px] min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-200 text-slate-700 hover:text-violet-700 flex items-center justify-center active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-violet-600"
              >
                <ShoppingCart className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
