'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Header from '@/components/Header';
import BottomNav from '@/components/BottomNav';
import ProductCatalog from '@/components/ProductCatalog';
import {
  AuthModal,
  DepositModal,
  useDeferredModal,
} from '@/components/DeferredStorefrontModals';
import { usePPOB } from '@/context/PPOBContext';
import {
  PRODUCT_CATEGORY_ORDER,
  decodeRouteCategory,
  productCategoryItem,
} from '@/lib/product-categories';
import type { ProductCategory } from '@/types/ppob';

export default function ProductCategoryPage() {
  const params = useParams<{ category: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isGuest, authPending, products } = usePPOB();
  const [isAuthOpen, setIsAuthOpen] = useDeferredModal();
  const [isDepositOpen, setIsDepositOpen] = useDeferredModal();

  const routeCategory = decodeRouteCategory(params.category);
  const category = PRODUCT_CATEGORY_ORDER.includes(routeCategory as ProductCategory) ||
    products.some((product) => product.category === routeCategory || product.customCategorySlug === routeCategory)
    ? routeCategory
    : null;
  const search = searchParams.get('search')?.trim() ?? '';
  const provider = searchParams.get('provider')?.trim() ?? '';
  const returnTo = searchParams.get('from') === 'all' ? '/produk' : '/';

  const openDeposit = () => {
    if (isGuest || authPending) setIsAuthOpen(true);
    else setIsDepositOpen(true);
  };

  if (!category) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-slate-900">Kategori tidak ditemukan</h1>
        <Link href="/produk" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-blue-700">
          Lihat semua layanan
        </Link>
      </main>
    );
  }

  const customCategoryName = products.find((product) => product.customCategorySlug === category)?.customCategoryName;
  const { label: builtInLabel, icon: Icon, iconClass, tileClass } = productCategoryItem(category);
  const label = customCategoryName ?? builtInLabel;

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
          onBack={() => router.replace(returnTo)}
          backFallback={returnTo}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
          <div className="mb-5 flex items-center gap-3">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${tileClass} ${iconClass}`}>
              <Icon className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-blue-700">Kategori layanan</p>
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{label}</h1>
              <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                {category === 'pulsa' || category === 'data'
                  ? 'Masukkan nomor tujuan, periksa operator, lalu pilih produk.'
                  : provider ? `Pilih produk ${provider} untuk cek tagihan.` : 'Pilih provider untuk melihat produk yang tersedia.'}
              </p>
            </div>
          </div>

          <ProductCatalog
            key={`${category}:${search}`}
            view="browse"
            showCategoryPicker={false}
            initialCategory={category}
            initialSearch={search}
            initialOperator={provider || undefined}
          />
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
