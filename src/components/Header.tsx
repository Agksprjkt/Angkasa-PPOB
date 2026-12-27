'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePPOB } from '@/context/PPOBContext';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  CircleAlert,
  FileText,
  Headphones,
  Home,
  LogIn,
  Menu,
  Search,
  Tag,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { markFailedSeen, useUnseenFailedCount } from '@/lib/notification-seen';
import StoreLogo from '@/components/StoreLogo';
import UserAvatar from '@/components/UserAvatar';
import { useProfileOverlay } from '@/context/ProfileOverlayContext';

interface HeaderProps {
  onOpenAuth?: () => void;
  onOpenHistory?: () => void;
  onOpenHome?: () => void;
  onOpenOrders?: () => void;
  onOpenPromo?: () => void;
  onOpenLegal?: () => void;
  onOpenDeposit?: () => void;
  showDesktopNavigation?: boolean;
  activeTab?: 'home' | 'promo' | 'orders' | 'help';
  dark?: boolean;
  mobileBack?: boolean;
  onBack?: () => void;
  // Route used only when the browser has no in-app history to step back to.
  backFallback?: string;
  mobileMenuMode?: boolean;
  mobileMenuOpen?: boolean;
  onMobileMenuToggle?: () => void;
  onOpenBlog?: () => void;
  // Mobile-only: header starts transparent and turns into a glass card once scrolled.
  transparentUntilScroll?: boolean;
}

export default function Header({
  onOpenAuth = () => {},
  onOpenHistory,
  onOpenHome,
  onOpenOrders,
  onOpenPromo,
  onOpenLegal,
  onOpenDeposit,
  showDesktopNavigation = true,
  activeTab,
  dark = false,
  mobileBack = false,
  onBack,
  backFallback = '/',
  mobileMenuMode = false,
  mobileMenuOpen,
  onMobileMenuToggle,
  onOpenBlog,
  transparentUntilScroll = false,
}: HeaderProps) {
  const { currentUser, role, authPending, transactions, products, storeName } =
    usePPOB();
  const { toggleProfile, closeProfile } = useProfileOverlay();
  const router = useRouter();
  const pathname = usePathname();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isDesktopSearchOpen, setIsDesktopSearchOpen] = useState(false);
  const [isNotificationsExpanded, setIsNotificationsExpanded] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchError, setSearchError] = useState('');
  const [isScrolled, setIsScrolled] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement>(null);

  const notifications = transactions
    .filter((transaction) => transaction.status === 'pending' || transaction.status === 'failed')
    .slice(0, 5);
  const failedIds = useMemo(
    () => transactions.filter((t) => t.status === 'failed').map((t) => t.id),
    [transactions],
  );
  const unseenFailed = useUnseenFailedCount(failedIds);

  const openNotifications = () => {
    setIsNotificationsExpanded((expanded) => {
      const next = !expanded;
      if (next) markFailedSeen(failedIds);
      return next;
    });
  };
  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase('id-ID');
    if (!query) return [];
    return products
      .filter((product) =>
        product.status === 'active' &&
        `${product.name} ${product.operator} ${product.description}`
          .toLocaleLowerCase('id-ID')
          .includes(query),
      )
      .slice(0, 6);
  }, [products, searchQuery]);

  const dashboardPath = role === 'admin'
    ? '/admin'
    : role === 'agent'
      ? '/agent'
      : '/dashboard';

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    // Next's App Router keeps its position in `history.state.idx`. Using it means
    // one tap steps back exactly one page instead of jumping to the home page,
    // while a deep link (idx 0) still lands on the fallback route.
    const depth = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (depth > 0) {
      router.back();
    } else {
      router.push(backFallback);
    }
  };

  const handleProfileToggle = () => {
    if (pathname === '/profile') {
      handleBack();
      return;
    }
    toggleProfile();
    setIsSearchOpen(false);
    setIsDesktopSearchOpen(false);
    setIsNotificationsExpanded(false);
  };


  useEffect(() => {
    if (!isSearchOpen) return;
    searchInputRef.current?.focus();
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isDesktopSearchOpen) return;
    desktopSearchInputRef.current?.focus();
  }, [isDesktopSearchOpen]);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setIsScrolled(window.scrollY > 8);
    };
    const handleScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!actionsRef.current?.contains(event.target as Node)) {
        setIsSearchOpen(false);
        setIsDesktopSearchOpen(false);
        setIsNotificationsExpanded(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSearchOpen(false);
        setIsDesktopSearchOpen(false);
        setIsNotificationsExpanded(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const navigateToSearchCategory = (category: string, query: string) => {
    const currentFrom = new URLSearchParams(window.location.search).get('from');
    const from = pathname === '/produk' || currentFrom === 'all' ? 'all' : 'home';
    const params = new URLSearchParams({ search: query, from });
    router.push(`/produk/${encodeURIComponent(category)}?${params.toString()}`);
  };

  const handleProductSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = searchQuery.trim();
    const firstResult = searchResults[0];
    if (!query || !firstResult) {
      setSearchError(query ? 'Produk tidak ditemukan.' : 'Masukkan nama produk yang ingin dicari.');
      return;
    }
    setSearchError('');
    setIsSearchOpen(false);
    setIsDesktopSearchOpen(false);
    navigateToSearchCategory(firstResult.category, query);
  };

  const selectSearchResult = (category: string) => {
    const query = searchQuery.trim();
    setSearchError('');
    setIsSearchOpen(false);
    setIsDesktopSearchOpen(false);
    navigateToSearchCategory(category, query);
  };

  const openHistory = () => {
    setIsNotificationsExpanded(false);
    if (onOpenHistory) {
      onOpenHistory();
      return;
    }
    router.push(dashboardPath === '/dashboard' ? '/dashboard/transactions' : dashboardPath);
  };

  const controlClass = 'liquid-glass-control text-slate-800 hover:text-slate-950';
  const desktopNavButtonClass = (active = false) =>
    `flex min-h-10 items-center gap-2 px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${
        dark
          ? active
            ? 'border-b-2 border-cyan-300 text-white focus-visible:ring-cyan-200'
            : 'border-b-0 text-slate-400 hover:text-white focus-visible:ring-cyan-200'
          : active
            ? 'border-b-2 border-blue-700 text-blue-700 focus-visible:ring-blue-600'
            : 'border-b-0 text-slate-600 hover:text-slate-950 focus-visible:ring-blue-600'
    }`;

  return (
    <>
      <header
        className="liquid-glass-header"
        data-transparent={transparentUntilScroll ? 'true' : undefined}
        data-scrolled={transparentUntilScroll && isScrolled ? 'true' : 'false'}
      >
      <div
        ref={actionsRef}
        className={`relative mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-2 px-2.5 sm:h-16 sm:gap-3 sm:px-4 lg:px-6 ${
          dark ? 'border-slate-800' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {mobileMenuMode && (
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Tutup navigasi dokumen legal' : 'Buka navigasi dokumen legal'}
              aria-expanded={mobileMenuOpen}
              onClick={() => onMobileMenuToggle?.()}
              className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center text-slate-600 transition hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 md:hidden"
            >
              {mobileMenuOpen
                ? <X className="h-[18px] w-[18px]" strokeWidth={2.25} aria-hidden="true" />
                : <Menu className="h-[18px] w-[18px]" strokeWidth={2.25} aria-hidden="true" />}
            </button>
          )}
          {mobileBack && (
            <button
              type="button"
              aria-label="Kembali"
              title="Kembali"
              onClick={handleBack}
              className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center text-slate-600 transition hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2.25} aria-hidden="true" />
            </button>
          )}
          <Link
            href="/"
            aria-label={storeName}
            onClick={() => {
              if (pathname !== '/profile') closeProfile();
            }}
            className="-my-2 flex min-h-11 min-w-0 items-center py-2"
          >
            <StoreLogo
              imageClassName="max-h-8 max-w-[36vw] min-[400px]:max-h-10 min-[400px]:max-w-[44vw] sm:max-h-9 sm:max-w-56 min-[800px]:max-h-10"
              textClassName={`max-w-[30vw] truncate font-momo-trust text-sm font-normal leading-tight sm:max-w-56 sm:text-lg ${
                dark ? 'text-white' : 'text-slate-900'
              }`}
            />
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            aria-label="Notifikasi"
            aria-expanded={isNotificationsExpanded}
            onClick={() => {
              setIsSearchOpen(false);
              setIsDesktopSearchOpen(false);
              openNotifications();
            }}
            className={`relative flex h-10 w-10 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${controlClass}`}
          >
            <Bell className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            {unseenFailed > 0 && (
              <span
                aria-label={`${unseenFailed} transaksi gagal belum dilihat`}
                className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold leading-none text-white"
              >
                {unseenFailed > 9 ? '9+' : unseenFailed}
              </span>
            )}
          </button>
          <div className="relative hidden lg:block">
            <button
              type="button"
              aria-label={isDesktopSearchOpen ? 'Tutup pencarian' : 'Cari produk'}
              aria-expanded={isDesktopSearchOpen}
              aria-controls="header-product-search-desktop"
              onClick={() => {
                setIsDesktopSearchOpen((open) => !open);
                setIsSearchOpen(false);
                setIsNotificationsExpanded(false);
                setSearchError('');
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${controlClass}`}
            >
              {isDesktopSearchOpen
                ? <X className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
                : <Search className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />}
            </button>
            <form
              onSubmit={handleProductSearch}
              aria-hidden={!isDesktopSearchOpen}
              style={{ width: isDesktopSearchOpen ? '18rem' : '0px' }}
              className={`absolute right-full top-1/2 mr-2 -translate-y-1/2 overflow-hidden transition-[width,opacity] duration-300 ease-out ${
                isDesktopSearchOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              <label htmlFor="header-product-search-desktop" className="sr-only">
                Cari game atau voucher
              </label>
              <div className={`flex h-11 w-full items-center gap-2 rounded-full border px-3 ${
                dark
                  ? 'border-slate-700 bg-slate-800 text-slate-300'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}>
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                <input
                  ref={desktopSearchInputRef}
                  id="header-product-search-desktop"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setSearchError('');
                  }}
                  placeholder="Cari game atau voucher"
                  autoComplete="off"
                  disabled={!isDesktopSearchOpen}
                  className={`min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400 ${
                    dark ? 'text-white' : 'text-slate-900'
                  }`}
                />
              </div>
              {searchError && (
                <p role="alert" className="absolute left-0 top-full mt-1 text-xs text-rose-500">
                  {searchError}
                </p>
              )}
            </form>
          </div>
          <button
            type="button"
            aria-label="Cari produk"
            aria-expanded={isSearchOpen}
            onClick={() => {
              setIsSearchOpen((open) => !open);
              setIsDesktopSearchOpen(false);
              setIsNotificationsExpanded(false);
              setSearchError('');
            }}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 lg:hidden ${controlClass}`}
          >
            <Search className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={currentUser ? `Profil ${currentUser.name}` : 'Profil akun'}
            onClick={handleProfileToggle}
            className={`liquid-glass-control-strong hidden h-10 w-10 items-center justify-center overflow-hidden rounded-full text-sm font-bold ring-1 ring-inset transition focus-visible:outline-none focus-visible:ring-2 lg:flex ${
              dark
                ? 'text-slate-900 ring-slate-700 focus-visible:ring-cyan-200'
                : 'text-blue-800 ring-slate-200 focus-visible:ring-blue-600'
            }`}
          >
            {currentUser ? (
              <UserAvatar
                name={currentUser.name}
                image={currentUser.image}
                className="h-10 w-10"
                fallbackClassName="bg-transparent text-current"
                iconClassName="h-5 w-5"
              />
            ) : (
              <UserRound className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            aria-label={currentUser ? `Profil ${currentUser.name}` : 'Profil akun'}
            onClick={handleProfileToggle}
            className={`liquid-glass-control-strong flex h-10 w-10 items-center justify-center overflow-hidden rounded-full text-sm font-bold ring-1 ring-inset transition focus-visible:outline-none focus-visible:ring-2 lg:hidden ${
              dark
                ? 'text-slate-900 ring-slate-700 focus-visible:ring-cyan-200'
                : 'text-blue-800 ring-slate-200 focus-visible:ring-blue-600'
            }`}
          >
            {currentUser ? (
              <UserAvatar
                name={currentUser.name}
                image={currentUser.image}
                className="h-10 w-10"
                fallbackClassName="bg-transparent text-current"
                iconClassName="h-5 w-5"
              />
            ) : (
              <UserRound className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            )}
          </button>
        </div>

        {isSearchOpen && (
          <div className="absolute right-2 top-[calc(100%+0.5rem)] z-50 w-[min(26rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl lg:hidden">
            <form onSubmit={handleProductSearch} className="border-b border-slate-100 p-3">
              <label htmlFor="header-product-search" className="sr-only">Cari produk</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  id="header-product-search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setSearchError('');
                  }}
                  placeholder="Cari pulsa, paket data, game..."
                  autoComplete="off"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              {searchError && <p role="alert" className="mt-2 text-xs text-rose-700">{searchError}</p>}
            </form>
            {searchQuery.trim() && (
              searchResults.length ? (
                <div className="max-h-72 overflow-y-auto p-2">
                  {searchResults.map((product) => (
                    <button
                      type="button"
                      key={product.id}
                      onClick={() => selectSearchResult(product.category)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">{product.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">{product.operator}</span>
                      </span>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] capitalize text-slate-600">
                        {product.category}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="p-4 text-center text-sm text-slate-500">Produk tidak ditemukan.</p>
              )
            )}
          </div>
        )}

        {isNotificationsExpanded && (
          <div className="absolute right-2 top-[calc(100%+0.5rem)] z-50 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <p className="text-sm font-semibold text-slate-900">Notifikasi</p>
              <button
                type="button"
                aria-label="Tutup notifikasi"
                onClick={() => setIsNotificationsExpanded(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {notifications.length ? (
              <div className="max-h-72 overflow-y-auto">
                {notifications.map((transaction) => {
                  const failed = transaction.status === 'failed';
                  return (
                    <button
                      key={transaction.id}
                      type="button"
                      onClick={openHistory}
                      className="flex w-full items-start gap-2.5 border-b border-slate-100 px-4 py-3 text-left last:border-b-0 hover:bg-slate-50"
                    >
                      <span className={`mt-0.5 rounded-full p-1 ${failed ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700'}`}>
                        <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-slate-900">
                          {failed ? 'Transaksi gagal' : 'Transaksi diproses'}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-slate-600">
                          {transaction.productName} · {transaction.destination}
                        </span>
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={openHistory}
                  className="w-full px-4 py-2.5 text-center text-xs font-semibold text-blue-700 hover:bg-slate-50"
                >
                  Lihat riwayat transaksi
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-4 py-5 text-xs text-slate-500">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Belum ada transaksi yang perlu diperhatikan.
              </div>
            )}
          </div>
        )}
      </div>
      {showDesktopNavigation && (
        <nav
          aria-label="Navigasi utama"
          className={`mx-auto hidden min-h-11 w-full max-w-7xl items-center justify-between gap-4 border-t px-3 py-1 sm:px-6 lg:flex ${
            dark
              ? 'border-slate-800'
              : 'border-slate-200'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              aria-current={activeTab === 'home' ? 'page' : undefined}
              onClick={() => (onOpenHome ?? (() => router.push('/')))()}
              className={desktopNavButtonClass(activeTab === 'home')}
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              Top up
            </button>
            <button
              type="button"
              aria-current={activeTab === 'promo' ? 'page' : undefined}
              onClick={() => (onOpenPromo ?? (() => router.push('/promo')))()}
              className={desktopNavButtonClass(activeTab === 'promo')}
            >
              <Tag className="h-4 w-4" aria-hidden="true" />
              Promo
            </button>
            <Link href="/blog" onClick={onOpenBlog} className={`${desktopNavButtonClass(false)} max-lg:hidden`}><FileText className="h-4 w-4" aria-hidden="true" />Blog</Link>
            <button
              type="button"
              aria-current={activeTab === 'orders' ? 'page' : undefined}
              onClick={() => (onOpenOrders ?? (() => router.push('/cek-pesanan')))()}
              className={desktopNavButtonClass(activeTab === 'orders')}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              Pesanan
            </button>
            <button
              type="button"
              aria-current={activeTab === 'help' ? 'page' : undefined}
              onClick={() => router.push('/bantuan')}
              className={desktopNavButtonClass(activeTab === 'help')}
            >
              <Headphones className="h-4 w-4" aria-hidden="true" />
              Bantuan
            </button>
            <button
              type="button"
              onClick={() => (onOpenLegal ?? (() => router.push('/legal')))()}
              className={desktopNavButtonClass()}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Legal
            </button>
          </div>
          <button
            type="button"
            disabled={authPending}
            onClick={() => {
              if (onOpenDeposit) {
                onOpenDeposit();
              } else if (currentUser) {
                router.push(dashboardPath);
              } else {
                onOpenAuth();
              }
            }}
            className={`flex min-h-9 shrink-0 items-center gap-2 rounded-md border px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
              dark
                ? 'border-slate-700 text-slate-200 hover:bg-slate-800 focus-visible:ring-cyan-200'
                : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800 focus-visible:ring-blue-600'
            }`}
          >
            {currentUser ? (
              <>
                <Wallet className="h-4 w-4" aria-hidden="true" />
                Isi saldo
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Daftar dan Masuk
              </>
            )}
          </button>
        </nav>
      )}
      </header>
    </>
  );
}
