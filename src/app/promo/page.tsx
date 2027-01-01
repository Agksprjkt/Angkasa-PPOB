'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import BottomNav from '@/components/BottomNav';
import PromotionSlider from '@/components/PromotionSlider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Smartphone, Wifi, Ticket, Wallet, Gamepad2, Zap, FileText } from 'lucide-react';
import { AuthModal, DepositModal, DirectOrderModal, useDeferredModal } from '@/components/DeferredStorefrontModals';
import type { CatalogProduct, Product, ProductCategory } from '@/types/ppob';
import { usePPOB } from '@/context/PPOBContext';

const promoCategories: { id: ProductCategory; label: string; icon: typeof Smartphone }[] = [
  { id: 'pulsa', label: 'Pulsa', icon: Smartphone },
  { id: 'data', label: 'Paket Data', icon: Wifi },
  { id: 'voucher', label: 'Voucher', icon: Ticket },
  { id: 'ewallet', label: 'E-Wallet', icon: Wallet },
  { id: 'game', label: 'Game', icon: Gamepad2 },
  { id: 'pln', label: 'Token Listrik', icon: Zap },
  { id: 'tagihan', label: 'Tagihan', icon: FileText },
];

export default function PromoPage() {
  const router = useRouter();
  const { isGuest, authPending, products, role, catalogPending } = usePPOB();
  const [pages, setPages] = useState<Partial<Record<ProductCategory, number>>>({});
  const promoProducts = useMemo(() => products.filter(
    (product) => product.status === 'active' && product.promoBadge?.trim(),
  ), [products]);
  const [promoSeed] = useState(() => Math.random());
  const orderedPromos = useMemo(() => promoCategories.map(({ id }) => {
    const categoryProducts = promoProducts.filter((product) => product.category === id);
    const score = (product: CatalogProduct) => {
      let hash = promoSeed * 1e6 + id.length * 31;
      for (let index = 0; index < product.id.length; index += 1) {
        hash = (hash * 33 + product.id.charCodeAt(index)) % 2147483647;
      }
      return hash;
    };
    return { category: id, products: categoryProducts.sort((left, right) => score(left) - score(right)) };
  }), [promoProducts, promoSeed]);
  const [isAuthOpen, setIsAuthOpen, authVisited] = useDeferredModal();
  const [isDepositOpen, setIsDepositOpen, depositVisited] = useDeferredModal();
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [destination, setDestination] = useState('');
  const [serverZoneId, setServerZoneId] = useState<string | undefined>();

  const handleSelectPromoProduct = (product: CatalogProduct) => {
    setSelectedProduct({ ...product, sellPriceAgent: product.sellPriceAgent ?? product.sellPriceUser });
    setDestination('');
    setServerZoneId(undefined);
  };

  return (
    <div className="min-h-screen bg-transparent font-sans text-slate-900">
      <div className="relative flex min-h-screen flex-col pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-10">
        <Header
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenHome={() => router.push('/')}
          onOpenOrders={() => router.push('/cek-pesanan')}
          onOpenPromo={() => router.push('/promo')}
          onOpenLegal={() => router.push('/legal')}
          onOpenDeposit={() =>
            isGuest || authPending ? setIsAuthOpen(true) : setIsDepositOpen(true)
          }
          showDesktopNavigation
          activeTab="promo"
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-8">
            {!authPending && !isGuest && <PromotionSlider />}
            {catalogPending ? (
              <div className="space-y-8" aria-label="Memuat produk promo">
                {promoCategories.slice(0, 3).map(({ id }) => (
                  <section key={id} className="space-y-3">
                    <Skeleton className="h-6 w-32" />
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                      {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className={`rounded-xl ${index % 5 === 0 ? 'col-span-2 h-36' : 'h-32'}`} />)}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <div className="space-y-8">
                {orderedPromos.filter(({ products: items }) => items.length > 0).map(({ category, products: items }) => {
                  const group = promoCategories.find((item) => item.id === category)!;
                  const Icon = group.icon;
                  const page = pages[category] ?? 1;
                  const pageCount = Math.ceil(items.length / 8);
                  const pageItems = items.slice((page - 1) * 8, page * 8);
                  return (
                    <section key={category} aria-labelledby={`promo-${category}`}>
                      <div className="mb-3 flex items-center gap-2">
                        <Icon className="h-5 w-5 text-sky-700" aria-hidden="true" />
                        <h2 id={`promo-${category}`} className="text-lg font-bold text-slate-900">{group.label}</h2>
                        <Badge variant="secondary">{items.length}</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3 xl:grid-cols-6" data-promo-bento={category}>
                        {pageItems.map((product, index) => {
                          const featureCard = index === 0 || (index === 5 && pageItems.length > 5);
                          const price = role === 'agent' ? product.sellPriceAgent ?? product.sellPriceUser : product.sellPriceUser;
                          return (
                            <button
                              key={product.id}
                              type="button"
                              onClick={() => handleSelectPromoProduct(product)}
                              className={`group flex min-h-36 min-w-0 flex-col items-start rounded-xl border border-slate-200 bg-white p-2.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 sm:min-h-40 sm:p-3 ${featureCard ? 'col-span-2 min-h-40 bg-gradient-to-br from-sky-50 via-white to-white sm:min-h-48 sm:p-4 xl:col-span-2' : ''}`}
                              aria-label={`Beli ${product.name}, ${product.promoBadge}, Rp ${price.toLocaleString('id-ID')}`}
                            >
                              <div className="flex w-full min-w-0 items-start justify-between gap-1.5">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-50 sm:h-11 sm:w-11">
                                  {product.providerIconUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={product.providerIconUrl} alt="" className="h-full w-full object-contain" />
                                  ) : <Icon className="h-4 w-4 text-sky-700 sm:h-5 sm:w-5" aria-hidden="true" />}
                                </span>
                                <Badge className="max-w-[calc(100%-2.5rem)] shrink-0 truncate px-1.5 text-[9px] sm:px-2 sm:text-[10px]">{product.promoBadge}</Badge>
                              </div>
                              <span className="mt-2 line-clamp-2 w-full break-words text-xs font-semibold leading-snug text-slate-900 sm:mt-3 sm:text-sm">{product.name}</span>
                              <span className="mt-auto w-full break-words pt-2 text-xs font-bold leading-snug text-sky-800 sm:text-sm">Rp {price.toLocaleString('id-ID')}</span>
                            </button>
                          );
                        })}
                      </div>
                      {pageCount > 1 && (
                        <nav aria-label={`Halaman promo ${group.label}`} className="mt-4 flex items-center justify-center gap-3">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={page === 1}
                            onClick={() => setPages((current) => ({ ...current, [category]: page - 1 }))}
                          >
                            Sebelumnya
                          </Button>
                          <span aria-live="polite" className="text-sm tabular-nums text-slate-600">{page} / {pageCount}</span>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={page === pageCount}
                            onClick={() => setPages((current) => ({ ...current, [category]: page + 1 }))}
                          >
                            Berikutnya
                          </Button>
                        </nav>
                      )}
                    </section>
                  );
                })}
                {orderedPromos.every(({ products: items }) => items.length === 0) && (
                  <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">Belum ada produk promo aktif.</p>
                )}
              </div>
            )}
          </div>
        </main>

        <BottomNav
          activeTab="promo"
          setActiveTab={() => {}}
          className="lg:hidden"
          onOpenHome={() => router.push('/')}
          onOpenPromo={() => router.push('/promo')}
          onOpenOrders={() => router.push('/cek-pesanan')}
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenDeposit={() => isGuest || authPending ? setIsAuthOpen(true) : setIsDepositOpen(true)}
        />
        {selectedProduct && (
          <DirectOrderModal
            product={selectedProduct}
            destination={destination}
            serverZoneId={serverZoneId}
            open={Boolean(selectedProduct)}
            destinationEditable
            onOpenChange={(open) => { if (!open) setSelectedProduct(null); }}
            onRequireAuth={() => setIsAuthOpen(true)}
          />
        )}
        {authVisited && <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />}
        {depositVisited && <DepositModal open={isDepositOpen} onOpenChange={setIsDepositOpen} />}
      </div>
    </div>
  );
}
