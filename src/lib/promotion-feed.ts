import type { PromotionalBanner } from '@/types/ppob';
import { isPromotionPlacement } from '@/lib/promotion-placement';

export function isPromotionalBanner(value: unknown): value is PromotionalBanner {
  if (typeof value !== 'object' || value === null) return false;
  const banner = value as Record<string, unknown>;
  return typeof banner.id === 'string' &&
    typeof banner.title === 'string' &&
    typeof banner.description === 'string' &&
    typeof banner.imageUrl === 'string' &&
    typeof banner.targetPath === 'string' &&
    typeof banner.buttonLabel === 'string' &&
    isPromotionPlacement(banner.placement) &&
    typeof banner.sortOrder === 'number';
}

/** Active promotions for the storefront, shared by the slider, marquee, and popup. */
export async function fetchActivePromotions(signal?: AbortSignal) {
  const response = await fetch('/api/promotions', { cache: 'no-store', signal });
  const result: unknown = await response.json();
  if (
    !response.ok ||
    typeof result !== 'object' ||
    result === null ||
    !('banners' in result) ||
    !Array.isArray(result.banners)
  ) {
    throw new Error('Promosi belum dapat dimuat.');
  }
  return result.banners.filter(isPromotionalBanner);
}
