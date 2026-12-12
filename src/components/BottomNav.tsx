'use client';

import React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { usePPOB } from '@/context/PPOBContext';
import { ClipboardCheck, Home, Megaphone, Plus, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useProfileOverlay } from '@/context/ProfileOverlayContext';

type ActiveTab = 'home' | 'promo' | 'orders' | 'account';

interface BottomNavProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onOpenDeposit: () => void;
  onOpenAuth: () => void;
  onOpenHome?: () => void;
  onOpenPromo?: () => void;
  onOpenOrders?: () => void;
  className?: string;
  dark?: boolean;
  position?: 'fixed' | 'static';
}

export default function BottomNav({
  activeTab,
  setActiveTab,
  onOpenDeposit,
  onOpenAuth,
  onOpenHome,
  onOpenPromo,
  onOpenOrders,
  className,
  dark = false,
  position = 'fixed',
}: BottomNavProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isGuest, authPending } = usePPOB();
  const { toggleProfile } = useProfileOverlay();

  const itemClass = 'liquid-glass-nav-item flex h-full min-w-0 flex-col items-center justify-center gap-1 px-1 text-[10px] font-medium leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 sm:text-[11px]';

  return (
    <nav
      aria-label="Navigasi utama"
      className={cn(
        // Docked flush on mobile; still floating from sm: upwards.
        'liquid-glass-nav w-full max-w-none',
        position === 'fixed' ? 'mx-auto sm:max-w-xl' : 'sm:max-w-none',
        position === 'fixed' && 'fixed inset-x-0 bottom-0 z-40 sm:inset-x-6 sm:bottom-[calc(1.25rem+env(safe-area-inset-bottom))]',
        dark ? 'liquid-glass-nav-dark' : '',
        className,
      )}
    >
      <div className="grid h-[3.75rem] w-full grid-cols-5 items-center gap-0.5 sm:h-16 sm:gap-1">
        <button
          type="button"
          aria-current={activeTab === 'home' ? 'page' : undefined}
          aria-label="Beranda"
          title="Beranda"
          onClick={() => {
            setActiveTab('home');
            onOpenHome?.();
          }}
          className={itemClass}
        >
          <Home className="h-[19px] w-[19px]" aria-hidden="true" />
          <span>Beranda</span>
        </button>

        <button
          type="button"
          aria-current={activeTab === 'promo' ? 'page' : undefined}
          aria-label="Promo"
          title="Promo"
          onClick={() => {
            setActiveTab('promo');
            onOpenPromo?.();
          }}
          className={itemClass}
        >
          <Megaphone className="h-[19px] w-[19px]" aria-hidden="true" />
          <span>Promo</span>
        </button>

        <button
          type="button"
          aria-label={isGuest || authPending ? 'Masuk untuk top up' : 'Top up saldo'}
          title={isGuest || authPending ? 'Masuk untuk top up' : 'Top up saldo'}
          onClick={isGuest || authPending ? onOpenAuth : onOpenDeposit}
          className={cn(itemClass, 'liquid-glass-nav-accent h-full w-full justify-center')}
        >
          <Plus className="h-[19px] w-[19px]" aria-hidden="true" />
          <span className="text-[10px] font-semibold leading-none sm:text-[10px]">
            {isGuest || authPending ? 'Masuk' : 'Isi saldo'}
          </span>
        </button>

        <button
          type="button"
          aria-current={activeTab === 'orders' ? 'page' : undefined}
          aria-label="Cek pesanan"
          title="Cek pesanan"
          onClick={() => onOpenOrders?.()}
          className={itemClass}
        >
          <ClipboardCheck className="h-[19px] w-[19px]" aria-hidden="true" />
          <span>Pesanan</span>
        </button>

        <button
          type="button"
          aria-current={activeTab === 'account' ? 'page' : undefined}
          aria-label="Akun"
          title="Akun"
          onClick={() => {
            if (pathname === '/profile') {
              router.back();
              return;
            }
            toggleProfile();
          }}
          className={itemClass}
        >
          <UserRound className="h-[19px] w-[19px]" aria-hidden="true" />
          <span>Akun</span>
        </button>
      </div>
    </nav>
  );
}
