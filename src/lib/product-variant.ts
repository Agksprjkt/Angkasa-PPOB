import type { ProductCategory } from '@/types/ppob';

// Digiflazz returns a `type` field that already names the product series, e.g.
// XL -> "FlexMax", "Xtra Combo Flex", "Combo Lite". That value is the variant.
const GENERIC_TYPES = new Set(['', '-', 'umum', 'general', 'reguler', 'regular']);

// Only used when `type` is missing or generic. Ordered longest-first so
// "Xtra Combo Flex" wins over a bare "Combo".
const NAME_KEYWORDS = [
  'xtra combo vip plus',
  'xtra combo flex',
  'xtra combo',
  'combo lite',
  'combo',
  'flexmax',
  'flex max',
  'flexmini',
  'flex mini',
  'flex',
  'freedom internet',
  'freedom',
  'flash',
  'happy',
  'unlimited',
  'yellow',
  'jawa',
];

export type VariantSource = 'type' | 'name' | 'none';

export type VariantResolution = {
  variant: string | null;
  source: VariantSource;
};

function titleCase(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function clamp(value: string) {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length > 60 ? trimmed.slice(0, 60).trim() : trimmed;
}

// Infer types only for categories that use vendor series.
const VARIANT_CATEGORIES = new Set<ProductCategory>(['data', 'voucher']);

export function resolveVariant(input: {
  type?: string | null;
  productName: string;
  category: ProductCategory;
}): VariantResolution {
  if (!VARIANT_CATEGORIES.has(input.category)) {
    return { variant: null, source: 'none' };
  }

  const rawType = (input.type ?? '').trim();
  if (rawType && !GENERIC_TYPES.has(rawType.toLowerCase())) {
    const variant = clamp(rawType);
    if (variant) return { variant, source: 'type' };
  }

  const haystack = input.productName.toLowerCase();
  for (const keyword of NAME_KEYWORDS) {
    if (haystack.includes(keyword)) {
      return { variant: clamp(titleCase(keyword)), source: 'name' };
    }
  }

  return { variant: null, source: 'none' };
}

export function fitProductTypeOptions(
  widths: number[], available: number, gap: number, toggleWidth: number, selected: number,
): number[] {
  const indices = widths.map((_, index) => index);
  if (widths.reduce((total, width) => total + width, 0) + gap * (widths.length - 1) <= available) {
    return indices;
  }
  const visible = selected > 0 ? [0, selected] : [0];
  let remaining = available - toggleWidth - visible.reduce((total, index) => total + widths[index] + gap, 0);
  for (const index of indices) {
    if (visible.includes(index)) continue;
    const cost = widths[index] + gap;
    if (cost > remaining) continue;
    visible.push(index);
    remaining -= cost;
  }
  return visible.sort((a, b) => a - b);
}

// Stored values include admin overrides; inference still uses category rules.
export function resolveStoredVariant(product: {
  variant?: string | null;
  name: string;
  category: ProductCategory;
}): string | null {
  const stored = product.variant?.trim();
  if (stored) return stored;
  return resolveVariant({
    productName: product.name,
    category: product.category,
  }).variant;
}
