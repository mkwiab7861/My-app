import { useEffect } from 'react';
import { ArrowRight, BadgePercent, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  CartItem,
  convertPkrToInr,
  formatProductTypeLabel,
  Product,
  StoreSettings,
} from '../types/store';
import { ResilientImage } from './ResilientImage';

interface CartDrawerProps {
  open: boolean;
  cart: CartItem[];
  products: Product[];
  pkrPerInrRate?: number;
  storeSettings?: StoreSettings;
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  cart,
  products,
  pkrPerInrRate,
  storeSettings,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onCheckout,
}: CartDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const resolvedItems = cart
    .map((item) => {
      const product = products.find((p) => p.id === item.productId);
      return product ? { ...item, product } : null;
    })
    .filter((entry): entry is { productId: string; quantity: number; product: Product } => Boolean(entry));

  const baseTotalPkr = resolvedItems.reduce(
    (sum, item) => sum + item.product.pricePkr * item.quantity,
    0
  );
  const baseTotalUsdt = resolvedItems.reduce(
    (sum, item) => sum + item.product.priceUsdt * item.quantity,
    0
  );
  const paidQty = resolvedItems.reduce(
    (sum, item) =>
      sum + (!item.product.isFree && item.product.pricePkr > 0 ? item.quantity : 0),
    0
  );
  const bundleEnabled = Boolean(storeSettings?.bundleEnabled);
  const bundleMin = Math.max(2, storeSettings?.bundleMinItems || 2);
  const bundlePct = Math.min(90, Math.max(0, storeSettings?.bundleDiscountPercent || 0));
  const bundleActive = bundleEnabled && bundlePct > 0 && paidQty >= bundleMin;
  const bundleRemaining = bundleEnabled && bundlePct > 0 && paidQty > 0 && paidQty < bundleMin
    ? bundleMin - paidQty
    : 0;
  const discountFactor = bundleActive ? bundlePct / 100 : 0;
  const baseTotalInr = convertPkrToInr(baseTotalPkr, pkrPerInrRate);
  const bundleDiscountInr =
    discountFactor > 0
      ? Math.min(Math.max(0, baseTotalInr - 1), Math.round(baseTotalInr * discountFactor))
      : 0;
  const totalInr = Math.max(0, baseTotalInr - bundleDiscountInr);
  const totalPkr =
    discountFactor > 0
      ? Math.max(1, Math.round(baseTotalPkr * (1 - discountFactor)))
      : baseTotalPkr;
  const totalUsdt =
    discountFactor > 0
      ? Math.max(0.01, Math.round(baseTotalUsdt * (1 - discountFactor) * 100) / 100)
      : baseTotalUsdt;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping cart"
    >
      <div
        className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <aside className="relative z-10 w-full max-w-md h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 motion-safe:animate-[drawerInRight_220ms_cubic-bezier(0.16,1,0.3,1)]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900">
              Your Cart
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {resolvedItems.reduce((acc, i) => acc + i.quantity, 0)} items selected
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {resolvedItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="font-display font-semibold text-slate-800">
                Your cart is empty
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-[240px]">
                Add any paid APK, HTML analyzer, or video guide to checkout with NayaPay (Pakistan · PKR), PhonePe (Indian · INR), or USDT (All World).
              </p>
            </div>
          ) : (
            resolvedItems.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="flex gap-3 p-3 rounded-xl border border-slate-200 bg-white"
              >
                <div className="w-20 h-16 rounded-lg overflow-hidden bg-slate-50 border border-slate-100 shrink-0">
                  <ResilientImage
                    src={product.previewImage}
                    alt={product.title}
                    format={product.format}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-mono text-slate-500">
                    {formatProductTypeLabel(product.format)} · {product.fileSize}
                  </p>
                  <h3 className="font-display font-semibold text-sm text-slate-900 truncate">
                    {product.title}
                  </h3>
                  <div className="mt-1 space-y-0.5 tabular-nums">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        ₹{convertPkrToInr(product.pricePkr * quantity, pkrPerInrRate).toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        ${(product.priceUsdt * quantity).toFixed(1)} USDT
                      </span>
                    </div>
                    <p className="text-[10px] font-mono text-slate-400">
                      ≈ Rs {Math.round(product.pricePkr * quantity).toLocaleString('en-PK')} PKR
                    </p>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between">
                    <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(product.id, -1)}
                        aria-label="Decrease quantity"
                        className="w-9 h-9 flex items-center justify-center text-slate-600 hover:text-slate-900"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-mono font-semibold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(product.id, 1)}
                        aria-label="Increase quantity"
                        className="w-9 h-9 flex items-center justify-center text-slate-600 hover:text-slate-900"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveItem(product.id)}
                      aria-label={`Remove ${product.title}`}
                      className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {resolvedItems.length > 0 && (
          <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
            {bundleActive && bundleDiscountInr > 0 && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <BadgePercent className="w-3.5 h-3.5 shrink-0" />
                  <span>Bundle Deal ({bundlePct}% OFF)</span>
                </span>
                <span className="font-mono font-bold tabular-nums">
                  -₹{bundleDiscountInr.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            {bundleRemaining > 0 && (
              <div className="rounded-xl bg-teal-50 border border-teal-200 px-3 py-2 text-xs text-teal-800 flex items-center gap-1.5">
                <BadgePercent className="w-3.5 h-3.5 shrink-0 text-teal-600" />
                <span>
                  Add <strong>{bundleRemaining}</strong> more paid{' '}
                  {bundleRemaining === 1 ? 'item' : 'items'} for{' '}
                  <strong>{bundlePct}% OFF</strong> bundle!
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600 font-medium">Total Payable</span>
              <div className="text-right tabular-nums">
                {bundleDiscountInr > 0 && (
                  <p className="text-[11px] font-mono text-slate-400 line-through">
                    ₹{baseTotalInr.toLocaleString('en-IN')} INR
                  </p>
                )}
                <p className="font-display font-bold text-lg text-slate-900">
                  ₹{totalInr.toLocaleString('en-IN')} INR
                </p>
                <p className="text-[11px] font-mono text-slate-500">
                  ≈ Rs {Math.round(totalPkr).toLocaleString('en-PK')} PKR · <span className="text-teal-700">${totalUsdt.toFixed(2)} USDT</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onCheckout}
              className="btn-3d-teal w-full min-h-[48px] px-5 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
