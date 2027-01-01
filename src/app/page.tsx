'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import BalanceCard from '@/components/BalanceCard';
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
import StorefrontPromoRail from '@/components/StorefrontPromoRail';
import { AuthModal, DepositModal, useDeferredModal } from '@/components/DeferredStorefrontModals';
import { PRODUCT_CATEGORY_ORDER } from '@/lib/product-categories';
import { latestPublicArticles, type PublicBlogPost } from '@/lib/public-blog-api';
import { consumeLoginWelcome, wibGreeting } from '@/lib/login-welcome';
import type { ProductCategory } from '@/types/ppob';

export default function HomePage() {
  const [latestArticles, setLatestArticles] = useState<PublicBlogPost[]>([]);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isGuest, authPending, currentUser } = usePPOB();
  const [greetingNow, setGreetingNow] = useState(() => new Date());
  const [welcomeActive, setWelcomeActive] = useState(false);

  const [activeTab, setActiveTab] = useState<'home' | 'promo' | 'orders' | 'account'>('home');
  const requestedCategory = searchParams.get('category');
  const hasCategoryInUrl = Boolean(requestedCategory);

  const [isDepositModalOpen, setIsDepositModalOpen, depositVisited] = useDeferredModal();
  const [isAuthModalOpen, setIsAuthModalOpen, authVisited] = useDeferredModal();

  useEffect(() => {
    const controller = new AbortController();
    void latestPublicArticles(controller.signal)
      .then((articles) => {
        if (!controller.signal.aborted) setLatestArticles(articles.slice(0, 2));
      })
      .catch(() => {
        if (!controller.signal.aborted) setLatestArticles([]);
      })
    return () => controller.abort();
  }, []);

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
            {!authPending && isGuest && (
              <div className="mx-auto max-w-7xl">
                <PromotionSlider />
              </div>
            )}
            <div className="space-y-3">
              {!authPending && !isGuest && currentUser && (
                <section aria-label="Akun dan saldo">
                  <BalanceCard
                    userName={currentUser.name}
                    greeting={accountGreeting}
                    compact
                    onOpenDeposit={() => setIsDepositModalOpen(true)}
                  />
                </section>
              )}
              <ProductCategoryGrid variant="home" />
            </div>
            <div className="mx-auto -mt-4 max-w-6xl">
              <StorefrontSections />
            </div>
            <div className="mx-auto max-w-6xl">
              <FeaturedProductsSection />
            </div>
            <div className="-mt-6 space-y-3">
              <StorefrontPromoRail />
              {latestArticles.length > 0 && (
                <section className="storefront-latest-articles" aria-labelledby="latest-articles-heading">
                  <div className="storefront-latest-articles-heading">
                    <h2 id="latest-articles-heading">Artikel terbaru</h2>
                    <Link href="/blog">Lihat semua</Link>
                  </div>
                  <div className="storefront-latest-articles-grid">
                    {latestArticles.map((article) => (
                      <article key={article.id} className="storefront-latest-article-card">
                        {article.coverFile && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/blog-assets/${encodeURIComponent(article.coverFile)}`}
                            alt={article.coverAlt}
                            className="storefront-latest-article-image"
                            loading="lazy"
                          />
                        )}
                        <div className="storefront-latest-article-copy">
                          <h3>
                            <Link href={`/blog/${encodeURIComponent(article.slug)}`}>
                              {article.title}
                            </Link>
                          </h3>
                          <p>{article.excerpt}</p>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}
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
