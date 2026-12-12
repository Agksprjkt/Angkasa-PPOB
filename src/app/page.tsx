'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { usePPOB } from '@/context/PPOBContext';
import Header from '@/components/Header';
import BottomNav from '@/components/BottomNav';
import PromotionSlider from '@/components/PromotionSlider';
import PromoMarquee from '@/components/PromoMarquee';
import PromoPopup from '@/components/PromoPopup';
import StorefrontSections from '@/components/StorefrontSections';
import FeaturedProductsSection from '@/components/FeaturedProductsSection';
import ProductCatalog from '@/components/ProductCatalog';
import ProductCategoryGrid from '@/components/ProductCategoryGrid';
import { AuthModal, DepositModal, useDeferredModal } from '@/components/DeferredStorefrontModals';
import { PRODUCT_CATEGORY_ORDER } from '@/lib/product-categories';
import type { ProductCategory } from '@/types/ppob';

export default function HomePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isGuest, authPending } = usePPOB();

  const [activeTab, setActiveTab] = useState<'home' | 'promo' | 'orders' | 'account'>('home');
  const requestedCategory = searchParams.get('category');
  const hasCategoryInUrl = Boolean(requestedCategory);

  const [isDepositModalOpen, setIsDepositModalOpen, depositVisited] = useDeferredModal();
  const [isAuthModalOpen, setIsAuthModalOpen, authVisited] = useDeferredModal();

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
              <div className="lg:hidden">
                <ProductCategoryGrid variant="home" />
              </div>
              <div className="hidden lg:block">
                <ProductCatalog onRequireAuth={() => setIsAuthModalOpen(true)} />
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
