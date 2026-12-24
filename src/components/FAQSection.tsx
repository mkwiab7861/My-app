import { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { StoreSettings } from '../types/store';

interface FAQSectionProps {
  storeSettings: StoreSettings;
  onOpenSupport?: () => void;
}

export function FAQSection({ storeSettings, onOpenSupport }: FAQSectionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const bundleActive =
    Boolean(storeSettings.bundleEnabled) &&
    (storeSettings.bundleDiscountPercent || 0) > 0;
  const bundleMin = Math.max(2, storeSettings.bundleMinItems || 2);
  const bundlePct = storeSettings.bundleDiscountPercent || 0;

  const faqs = [
    {
      q: 'How do I receive my file after paying?',
      a: 'After sending payment via PhonePe (INR), NayaPay (PKR), USDT, or Wallet, enter your Transaction ID (TID) and screenshot. Once the store owner verifies your order, the direct download button unlocks automatically inside My Orders.',
    },
    {
      q: 'How long does payment verification take?',
      a: 'Orders with a clear Transaction ID and payment screenshot are usually verified quickly. You can also track any order anytime using your Order ID in My Orders.',
    },
    {
      q: 'Can I pay with my Wallet balance or earn referral commission?',
      a: 'Yes! Open Wallet & Refer to copy your personal referral link, share it with friends, and earn commission on verified orders. You can spend your Wallet balance directly at checkout without entering a TID or screenshot.',
    },
    {
      q: 'How do promo codes and bundle offers work?',
      a: bundleActive
        ? `Right now buying ${bundleMin}+ paid items together automatically gives you ${bundlePct}% OFF at checkout! You can also enter a promo code — the store automatically applies whichever single discount saves you more.`
        : 'Enter any active promo code in the Order Summary box at checkout to apply the discount automatically. When store bundle deals are active, buying multiple paid items together unlocks extra automatic savings.',
    },
    {
      q: 'Need a file password or setup help?',
      a: `Reach out directly via the in-app Customer Support button or Telegram (${storeSettings.supportTelegramSupport || storeSettings.supportTelegram}) and share your Order ID for fast help.`,
    },
  ];

  return (
    <section
      id="store-faq"
      aria-labelledby="store-faq-heading"
      className="pt-4 sm:pt-6 border-t border-slate-200/90"
    >
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-slate-900 text-cyan-300 flex items-center justify-center shrink-0">
            <HelpCircle className="w-4 h-4" />
          </div>
          <div>
            <h2
              id="store-faq-heading"
              className="font-display font-bold text-base sm:text-lg text-slate-900 leading-tight"
            >
              Quick Answers (FAQ)
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500">
              Everything you need to know about orders, downloads &amp; offers
            </p>
          </div>
        </div>
        {onOpenSupport && (
          <button
            type="button"
            onClick={onOpenSupport}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 underline underline-offset-4 shrink-0"
          >
            Ask Support
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-200/80 overflow-hidden shadow-xs">
        {faqs.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={item.q}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="w-full px-4 py-3 sm:px-5 sm:py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors"
              >
                <span className="font-display font-semibold text-xs sm:text-sm text-slate-900">
                  {item.q}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180 text-teal-700' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-4 pb-3.5 sm:px-5 sm:pb-4 -mt-1 text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
