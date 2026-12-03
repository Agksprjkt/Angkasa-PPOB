'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Percent, X } from 'lucide-react';
import { fetchActivePromotions } from '@/lib/promotion-feed';
import type { PromotionalBanner } from '@/types/ppob';

const dismissKey = 'ppob-promo-marquee-dismissed';
const barHeightVar = '--promo-bar-height';

// Both values come from browser APIs, so they are read through stores: the server
// snapshot keeps the first paint stable and no effect has to copy them into state.
const dismissListeners = new Set<() => void>();

function subscribeDismissed(listener: () => void) {
  dismissListeners.add(listener);
  return () => {
    dismissListeners.delete(listener);
  };
}

function getDismissed() {
  try {
    return window.sessionStorage.getItem(dismissKey) === '1';
  } catch {
    return false;
  }
}

function getDismissedOnServer() {
  return true;
}

function dismissMarquee() {
  try {
    window.sessionStorage.setItem(dismissKey, '1');
  } catch {
    // A blocked storage only costs the memory of the dismissal.
  }
  dismissListeners.forEach((listener) => listener());
}

function subscribeReducedMotion(listener: () => void) {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

function getReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getReducedMotionOnServer() {
  return false;
}

type MarqueeItem = {
  id: string;
  text: string;
  target: string;
};

function MarqueeRun({
  items,
  ariaHidden,
  onOpen,
}: {
  items: MarqueeItem[];
  ariaHidden?: boolean;
  onOpen: (item: MarqueeItem) => void;
}) {
  return (
    <div
      aria-hidden={ariaHidden ? 'true' : undefined}
      className="flex min-w-[100vw] shrink-0 items-center justify-around gap-8 px-4"
    >
      {items.map((item) => (
        <span
          key={`${ariaHidden ? 'copy-' : ''}${item.id}`}
          className="shrink-0 whitespace-nowrap px-3 text-[11px] font-semibold tracking-wide sm:px-4 sm:text-xs"
        >
          {item.target && !ariaHidden ? (
            <button
              type="button"
              onClick={() => onOpen(item)}
              className="underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {item.text}
            </button>
          ) : (
            item.text
          )}
        </span>
      ))}
    </div>
  );
}

export default function PromoMarquee() {
  const router = useRouter();
  const [promotions, setPromotions] = useState<PromotionalBanner[]>([]);
  const isDismissed = useSyncExternalStore(
    subscribeDismissed,
    getDismissed,
    getDismissedOnServer,
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getReducedMotionOnServer,
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchActivePromotions(controller.signal)
      .then((feed) => setPromotions(feed.filter((item) => item.placement === 'marquee')))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          console.error('[STOREFRONT_MARQUEE_LOAD_FAILED]', error);
        }
      });
    return () => controller.abort();
  }, []);

  const items = useMemo<MarqueeItem[]>(
    () => promotions
      .filter((promotion) => promotion.title.trim())
      .map((promotion) => ({
        id: promotion.id,
        text: promotion.title.trim(),
        target: promotion.targetPath.trim(),
      })),
    [promotions],
  );
  const isVisible = items.length > 0 && !isDismissed;

  // The sticky header sits below this bar, so it has to know how much room the
  // bar takes. A CSS variable keeps the offset in one place.
  useEffect(() => {
    const root = document.documentElement;
    if (isVisible) {
      root.style.setProperty(barHeightVar, '1.75rem');
    } else {
      root.style.removeProperty(barHeightVar);
    }
    return () => {
      root.style.removeProperty(barHeightVar);
    };
  }, [isVisible]);

  const openTarget = useCallback((item: MarqueeItem) => {
    if (!item.target) return;
    if (item.target.startsWith('#')) {
      document.querySelector(item.target)?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
      return;
    }
    if (/^https?:\/\//i.test(item.target)) {
      window.open(item.target, '_blank', 'noopener,noreferrer');
      return;
    }
    router.push(item.target);
  }, [reducedMotion, router]);

  if (!isVisible) return null;

  return (
    <div
      role="region"
      aria-label="Pengumuman promosi"
      className="promo-marquee sticky top-0 z-50 flex h-7 items-center overflow-hidden bg-rose-500 text-white"
    >
      <span className="flex h-full shrink-0 items-center bg-rose-600 px-1.5 sm:px-2.5">
        <Percent className="h-3 w-3" aria-hidden="true" />
      </span>
      <div className={`min-w-0 flex-1 ${reducedMotion ? 'overflow-x-auto' : 'overflow-hidden'}`}>
        <div
          className="promo-marquee-track flex w-max items-center"
          data-reduced-motion={reducedMotion ? 'true' : undefined}
        >
          <MarqueeRun items={items} onOpen={openTarget} />
          {!reducedMotion && <MarqueeRun items={items} ariaHidden onOpen={openTarget} />}
        </div>
      </div>
      <button
        type="button"
        onClick={dismissMarquee}
        aria-label="Tutup pengumuman"
        className="flex h-full w-8 shrink-0 items-center justify-center bg-rose-600/80 transition hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
