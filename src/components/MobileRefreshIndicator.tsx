'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const TRIGGER_DISTANCE = 84;
const MAX_PULL_DISTANCE = 112;
const IGNORE_SELECTOR = 'input, textarea, select, [contenteditable="true"], [data-no-pull-refresh]';

export default function MobileRefreshIndicator() {
  const router = useRouter();
  const pathname = usePathname();
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);
  const activePull = useRef(false);
  const routeKey = useRef(pathname);

  useEffect(() => {
    if (routeKey.current !== pathname) {
      routeKey.current = pathname;
      setRefreshing(false);
    }
  }, [pathname]);

  useEffect(() => {
    const onStart = (event: TouchEvent) => {
      if (refreshing || event.touches.length !== 1 || window.scrollY > 0) return;
      const target = event.target;
      if (target instanceof Element && target.closest(IGNORE_SELECTOR)) return;
      startY.current = event.touches[0].clientY;
      activePull.current = false;
    };

    const onMove = (event: TouchEvent) => {
      if (startY.current === null || event.touches.length !== 1 || window.scrollY > 0) return;
      const distance = event.touches[0].clientY - startY.current;
      if (distance <= 0) {
        activePull.current = false;
        setPullDistance(0);
        return;
      }
      activePull.current = true;
      setPullDistance(Math.min(MAX_PULL_DISTANCE, distance * 0.55));
      if (event.cancelable) event.preventDefault();
    };

    const onEnd = () => {
      if (activePull.current && pullDistance >= TRIGGER_DISTANCE * 0.55 && !refreshing) {
        setRefreshing(true);
        setPullDistance(0);
        router.refresh();
        window.setTimeout(() => setRefreshing(false), 1200);
      } else {
        setPullDistance(0);
      }
      startY.current = null;
      activePull.current = false;
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
  }, [pullDistance, refreshing, router]);

  if (!pullDistance && !refreshing) return null;
  const progress = Math.min(1, pullDistance / (TRIGGER_DISTANCE * 0.55));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={refreshing ? 'Memuat ulang halaman' : 'Tarik untuk memuat ulang'}
      className="mobile-refresh-indicator"
      style={{ transform: `translate(-50%, ${refreshing ? '12px' : `${pullDistance - 48}px`})`, opacity: refreshing ? 1 : Math.min(1, progress + 0.2) }}
    >
      <span className={`mobile-refresh-spinner${refreshing ? ' is-refreshing' : ''}`} style={{ transform: refreshing ? undefined : `rotate(${progress * 270}deg)` }}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M20 11a8 8 0 0 0-14.7-3L3 11m0-5v5h5M4 13a8 8 0 0 0 14.7 3L21 13m0 5v-5h-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="mobile-refresh-label">{refreshing ? 'Memuat ulang' : progress >= 1 ? 'Lepas untuk memuat ulang' : 'Tarik untuk memuat ulang'}</span>
    </div>
  );
}
