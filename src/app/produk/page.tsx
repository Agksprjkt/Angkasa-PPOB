'use client';

import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import BottomNav from '@/components/BottomNav';
import ProductCategoryGrid from '@/components/ProductCategoryGrid';
import {
  AuthModal,
  DepositModal,
  useDeferredModal,
} from '@/components/DeferredStorefrontModals';
import { usePPOB } from '@/context/PPOBContext';

export default function AllProductsPage() {
  const router = useRouter();
  const { isGuest, authPending } = usePPOB();
  const [isAuthOpen, setIsAuthOpen] = useDeferredModal();
  const [isDepositOpen, setIsDepositOpen] = useDeferredModal();

  const openDeposit = () => {
    if (isGuest || authPending) setIsAuthOpen(true);
    else setIsDepositOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50/60 font-sans text-slate-900">
      <div className="relative flex min-h-screen flex-col pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-10">
        <Header
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenHome={() => router.push('/')}
          onOpenOrders={() => router.push('/cek-pesanan')}
          onOpenLegal={() => router.push('/legal')}
          onOpenDeposit={openDeposit}
          showDesktopNavigation
          activeTab="home"
          mobileBack
          backFallback="/"
        />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">
              Angkasa PPOB
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
              Semua layanan
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
              Pilih kategori untuk melihat provider dan produk yang tersedia.
            </p>
          </div>
          <ProductCategoryGrid variant="index" />
        </main>

        <BottomNav
          activeTab="home"
          setActiveTab={() => {}}
          className="lg:hidden"
          onOpenHome={() => router.push('/')}
          onOpenPromo={() => router.push('/promo')}
          onOpenOrders={() => router.push('/cek-pesanan')}
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenDeposit={openDeposit}
        />
        <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />
        <DepositModal open={isDepositOpen} onOpenChange={setIsDepositOpen} />
      </div>
    </div>
  );
}
