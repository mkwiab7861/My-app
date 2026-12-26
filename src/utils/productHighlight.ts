import { Product } from '../types/store';

export interface ProductHighlight {
  isVip: boolean;
  isHotSale: boolean;
  isRecentSeller: boolean;
  isFeatured: boolean;
  label: 'VIP' | 'HOT' | null;
}

const VIP_PATTERN = /\b(vip|premium|exclusive|special|pro\s*edition|legend|master)\b/i;
const HOT_PATTERN = /\b(hot|trending|best\s*seller|top\s*selling|selling|flash|limited|mega|bumper)\b/i;

export function getProductHighlight(
  product: Product,
  recentVerifiedCount = 0
): ProductHighlight {
  const combined = `${product.title || ''} ${product.offerTag || ''} ${
    product.discountBadge || ''
  } ${product.subtitle || ''}`;

  const isVip = !product.isFree && VIP_PATTERN.test(combined);
  const isRecentSeller = !product.isFree && recentVerifiedCount > 0;
  const isHotKeyword = !product.isFree && HOT_PATTERN.test(combined);
  const isHotSale = isRecentSeller || isHotKeyword;
  const isFeatured = isVip || isHotSale;
  const label: 'VIP' | 'HOT' | null = isVip ? 'VIP' : isHotSale ? 'HOT' : null;

  return {
    isVip,
    isHotSale,
    isRecentSeller,
    isFeatured,
    label,
  };
}
