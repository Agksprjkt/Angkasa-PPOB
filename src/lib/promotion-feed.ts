import type { PromotionalBanner } from '@/types/ppob';
import { isPromotionPlacement } from './promotion-placement.ts';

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

let pendingFeed: Promise<PromotionalBanner[]> | undefined;

// Share concurrent reads without keeping stale banners for later visits.
export async function fetchActivePromotions(signal?: AbortSignal) {
  signal?.throwIfAborted();
  const feed = await (pendingFeed ??= readFeed().finally(() => { pendingFeed = undefined; }));
  signal?.throwIfAborted();
  return feed;
}

async function readFeed() {
  const response = await fetch('/api/promotions', { cache: 'no-store' });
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
