import { memo, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, ChevronRight, Sparkles, X } from 'lucide-react';
import {
  formatProductTypeLabel,
  getProductAgeInfo,
  Product,
  ProductFormat,
  PublicActivity,
} from '../types/store';

interface TickerItem {
  id: string;
  kind: 'verified_order' | 'new_listing';
  productId: string;
  productTitle: string;
  format: ProductFormat;
  metaText: string;
}

interface RealActivityTickerProps {
  products: Product[];
  activities: PublicActivity[];
  onOpenProduct: (productId: string) => void;
}

function formatRelativeTime(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Verified';
  const diffMs = Math.max(0, Date.now() - parsed.getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export const RealActivityTicker = memo(function RealActivityTicker({
  products,
  activities,
  onOpenProduct,
}: RealActivityTickerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  const items: TickerItem[] = useMemo(() => {
    const productIds = new Set(products.map((p) => p.id));

    const orderEntries: TickerItem[] = activities
      .filter((a) => a.kind === 'verified_order' && productIds.has(a.productId))
      .slice(0, 6)
      .map((a) => ({
        id: `act-${a.id}`,
        kind: 'verified_order',
        productId: a.productId,
        productTitle: a.productTitle,
        format: a.format,
        metaText: formatRelativeTime(a.createdAt),
      }));

    const newestProducts: TickerItem[] = [...products]
      .sort((a, b) => {
        const ta = new Date(a.createdAt || 0).getTime() || 0;
        const tb = new Date(b.createdAt || 0).getTime() || 0;
        return tb - ta;
      })
      .slice(0, 6)
      .map((p) => {
        const age = getProductAgeInfo(p.createdAt);
        return {
          id: `prod-${p.id}`,
          kind: 'new_listing',
          productId: p.id,
          productTitle: p.title,
          format: p.format,
          metaText: age ? age.badgeLabel : formatProductTypeLabel(p.format),
        };
      });

    // Interleave real verified orders and real newest listings cleanly
    const merged: TickerItem[] = [];
    const maxLen = Math.max(orderEntries.length, newestProducts.length);
    for (let i = 0; i < maxLen; i++) {
      if (orderEntries[i]) merged.push(orderEntries[i]);
      if (newestProducts[i]) merged.push(newestProducts[i]);
    }
    return merged.slice(0, 10);
  }, [products, activities]);

  useEffect(() => {
    if (items.length <= 1 || dismissed) return;
    let swapTimer: number | undefined;
    const interval = window.setInterval(() => {
      if (document.hidden) return;
      setVisible(false);
      swapTimer = window.setTimeout(() => {
        setActiveIndex((prev) => (prev + 1) % items.length);
        setVisible(true);
      }, 180);
    }, 4500);
    return () => {
      window.clearInterval(interval);
      if (swapTimer) window.clearTimeout(swapTimer);
    };
  }, [items.length, dismissed]);

  if (dismissed || items.length === 0) return null;

  const current = items[activeIndex % items.length];
  if (!current) return null;

  const isOrder = current.kind === 'verified_order';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-2 sm:pt-2.5">
      <div
        className={`flex items-center gap-2 rounded-xl border px-2.5 sm:px-3 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition-colors duration-200 ${
          isOrder
            ? 'bg-emerald-50/95 border-emerald-200/80 text-emerald-950'
            : 'bg-white border-teal-200/80 text-slate-900'
        }`}
        role="status"
        aria-live="polite"
      >
        <button
          type="button"
          onClick={() => onOpenProduct(current.productId)}
          className={`flex-1 min-w-0 flex items-center gap-2 text-left transition-[opacity,transform] duration-180 ${
            visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-0.5'
          }`}
        >
          <span
            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] ${
              isOrder
                ? 'bg-emerald-600 text-white'
                : 'bg-gradient-to-b from-slate-800 to-slate-950 text-cyan-300'
            }`}
          >
            {isOrder ? (
              <BadgeCheck className="w-3.5 h-3.5" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
          </span>

          <span className="min-w-0 flex-1 flex flex-wrap sm:flex-nowrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs leading-snug">
            <span
              className={`font-bold shrink-0 ${
                isOrder ? 'text-emerald-700' : 'text-teal-700'
              }`}
            >
              {isOrder ? 'Verified Order' : 'New Listing'}
            </span>
            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="font-semibold text-slate-900 truncate max-w-[180px] sm:max-w-md">
              {current.productTitle}
            </span>
            <span className="text-slate-400 text-[10px] sm:text-[11px] font-mono shrink-0">
              · {current.metaText}
            </span>
          </span>

          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Hide activity notification"
          className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-900/5 shrink-0 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
});
