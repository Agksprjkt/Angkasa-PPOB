'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, X } from 'lucide-react';
import { fetchActivePromotions } from '@/lib/promotion-feed';
import type { PromotionalBanner } from '@/types/ppob';

const seenKey = 'ppob-promo-popup-last-shown-at';
const sessionDurationMs = 24 * 60 * 60 * 1000;

function wasShownInCurrentSession() {
  try {
    const lastShownAt = Number(window.localStorage.getItem(seenKey));
    const elapsed = Date.now() - lastShownAt;
    return Number.isFinite(lastShownAt) && lastShownAt > 0 &&
      elapsed >= 0 && elapsed < sessionDurationMs;
  } catch {
    return false;
  }
}

function markShown() {
  try {
    window.localStorage.setItem(seenKey, String(Date.now()));
  } catch {
    // A blocked storage only costs the memory of the dismissal.
  }
}

export default function PromoPopup() {
  const router = useRouter();
  const [popup, setPopup] = useState<PromotionalBanner | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchActivePromotions(controller.signal)
      .then((feed) => {
        // Show only the first eligible popup in each 24-hour session.
        if (wasShownInCurrentSession()) return;
        const candidate = feed.find(
          (item) => item.placement === 'popup' && item.imageUrl,
        );
        if (candidate) {
          setPopup(candidate);
          markShown();
        }
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          console.error('[STOREFRONT_POPUP_LOAD_FAILED]', error);
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!popup) return;
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPopup(null);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [popup]);

  const openTarget = useCallback(() => {
    if (!popup) return;
    const target = popup.targetPath.trim();
    setPopup(null);
    if (!target) return;
    if (target.startsWith('#')) {
      document.querySelector(target)?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (/^https?:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
      return;
    }
    router.push(target);
  }, [popup, router]);

  if (!popup) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm animate-fadeIn">
      <div
        aria-hidden="true"
        className="absolute inset-0"
        onClick={() => setPopup(null)}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={popup.title || 'Promo'}
        className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl animate-slideUp"
      >
        <button
          ref={closeButtonRef}
          type="button"
          onClick={() => setPopup(null)}
          aria-label="Tutup promo"
          className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow-md transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={popup.imageUrl}
          alt={popup.title || 'Promo'}
          className="block max-h-[70vh] w-full object-contain"
        />
        {(popup.title || popup.buttonLabel) && (
          <div className="space-y-3 p-4">
            {popup.title && (
              <h2 className="text-base font-bold leading-snug text-slate-900">{popup.title}</h2>
            )}
            {popup.description && (
              <p className="text-sm leading-relaxed text-slate-600">{popup.description}</p>
            )}
            <button
              type="button"
              onClick={openTarget}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-sm font-semibold text-white transition hover:bg-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2"
            >
              {popup.buttonLabel || 'Lihat promo'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
