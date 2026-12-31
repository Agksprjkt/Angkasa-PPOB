'use client';

import React, { useState, useEffect } from 'react';
import { UserRound, Wallet } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { usePPOB } from '@/context/PPOBContext';
import Header from '@/components/Header';
import BottomNav from '@/components/BottomNav';
import PromotionSlider from '@/components/PromotionSlider';
import PromoMarquee from '@/components/PromoMarquee';
import PromoPopup from '@/components/PromoPopup';
import StorefrontSections from '@/components/StorefrontSections';
import FeaturedProductsSection from '@/components/FeaturedProductsSection';
import ProductCategoryGrid from '@/components/ProductCategoryGrid';
import { AuthModal, DepositModal, useDeferredModal } from '@/components/DeferredStorefrontModals';
import { PRODUCT_CATEGORY_ORDER } from '@/lib/product-categories';
import { consumeLoginWelcome, wibGreeting } from '@/lib/login-welcome';
import type { ProductCategory } from '@/types/ppob';

export default function HomePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isGuest, authPending, currentUser, balance } = usePPOB();
  const [greetingNow, setGreetingNow] = useState(() => new Date());
  const [welcomeActive, setWelcomeActive] = useState(false);

  const [activeTab, setActiveTab] = useState<'home' | 'promo' | 'orders' | 'account'>('home');
  const requestedCategory = searchParams.get('category');
  const hasCategoryInUrl = Boolean(requestedCategory);

  const [isDepositModalOpen, setIsDepositModalOpen, depositVisited] = useDeferredModal();
  const [isAuthModalOpen, setIsAuthModalOpen, authVisited] = useDeferredModal();

  useEffect(() => {
    if (authPending) return;
    let active = true;
    const checkTimer = window.setTimeout(() => {
      if (!active) return;
      const showWelcome = Boolean(currentUser) && consumeLoginWelcome();
      setWelcomeActive(showWelcome);
      setGreetingNow(new Date());
      if (showWelcome) {
        window.setTimeout(() => {
          if (active) setWelcomeActive(false);
        }, 10_000);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(checkTimer);
    };
  }, [authPending, currentUser]);

  useEffect(() => {
    if (authPending || !currentUser) return;
    const timer = window.setInterval(() => setGreetingNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [authPending, currentUser]);
  const accountGreeting = !currentUser
    ? 'Selamat datang'
    : welcomeActive
      ? 'Selamat datang'
      : wibGreeting(greetingNow);

  useEffect(() => {
    if (!requestedCategory || !PRODUCT_CATEGORY_ORDER.includes(requestedCategory as ProductCategory)) {
      return;
    }
    const search = searchParams.get('search')?.trim();
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    router.replace(`/produk/${requestedCategory}${query}`);
  }, [requestedCategory, router, searchParams]);

  return (
    <div className="min-h-screen bg-transparent font-sans text-slate-900 selection:bg-blue-200 selection:text-slate-950">
      <PromoMarquee />
      <div className="relative flex min-h-screen flex-col pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-0">
        <Header
          onOpenAuth={() => setIsAuthModalOpen(true)}
          onOpenHome={() => {
            setActiveTab('home');
            router.push('/');
          }}
          onOpenHistory={() => router.push('/dashboard/transactions')}
          onOpenOrders={() => {
            setActiveTab('orders');
            router.push('/cek-pesanan');
          }}
          onOpenDeposit={() =>
            isGuest || authPending
              ? setIsAuthModalOpen(true)
              : setIsDepositModalOpen(true)
          }
          showDesktopNavigation
          activeTab="home"
          mobileBack={hasCategoryInUrl}
          backFallback="/"
          transparentUntilScroll
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-8 animate-fadeIn">
              <div className="mx-auto max-w-7xl">
                <PromotionSlider />
              </div>
              <div className="mx-auto max-w-6xl">
                <FeaturedProductsSection />
              </div>
              <div className="mx-auto max-w-6xl">
                <StorefrontSections />
              </div>
              <div className="space-y-3">
                <section className="storefront-account-strip" aria-label="Informasi akun dan saldo" aria-busy={authPending}>
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="storefront-account-strip-icon" aria-hidden="true">
                      <UserRound className="h-4 w-4" strokeWidth={1.7} />
                    </span>
                    <div className="min-w-0">
                      <p className="storefront-account-strip-label">{authPending ? 'Akun' : accountGreeting}</p>
                      <p className="truncate text-sm font-semibold" title={currentUser?.name}>
                        {authPending ? 'Memuat akun...' : currentUser?.name || 'Pelanggan baru'}
                      </p>
                    </div>
                  </div>
                  <div className="storefront-account-strip-balance">
                    {authPending ? (
                      <span className="text-xs">Memuat saldo...</span>
                    ) : currentUser ? (
                      <>
                        <p className="storefront-account-strip-label inline-flex items-center gap-1.5">
                          <Wallet className="h-3 w-3" aria-hidden="true" /> Sisa saldo
                        </p>
                        <p className="storefront-account-strip-amount">Rp {balance.toLocaleString('id-ID')}</p>
                      </>
                    ) : (
                      <button type="button" onClick={() => setIsAuthModalOpen(true)} className="storefront-account-strip-login">
                        Masuk akun
                      </button>
                    )}
                  </div>
                </section>
                <ProductCategoryGrid variant="home" />
              </div>
          </div>
        </main>

      {authVisited && <AuthModal open={isAuthModalOpen} onOpenChange={setIsAuthModalOpen} />}
      {depositVisited && <DepositModal open={isDepositModalOpen} onOpenChange={setIsDepositModalOpen} />}

      {/* PWA Floating Install Prompt */}

      {/* Mobile Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenDeposit={() =>
          isGuest || authPending
            ? setIsAuthModalOpen(true)
            : setIsDepositModalOpen(true)
        }
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onOpenHome={() => {
          setActiveTab('home');
          router.push('/');
        }}
        onOpenPromo={() => {
          setActiveTab('promo');
          router.push('/promo');
        }}
        onOpenOrders={() => router.push('/cek-pesanan')}
        className="lg:hidden"
      />
      </div>
      <PromoPopup />
    </div>
  );
}
