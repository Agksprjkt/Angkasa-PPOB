'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  CreditCard,
  Share2,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import ProductCatalog from '@/components/ProductCatalog';
import PhonePurchaseDrawer from '@/components/PhonePurchaseDrawer';
import BottomNav from '@/components/BottomNav';
import { AuthModal, DepositModal, DirectOrderModal, useDeferredModal } from '@/components/DeferredStorefrontModals';
import Header from '@/components/Header';
import { Button } from '@/components/ui/button';
import { usePPOB } from '@/context/PPOBContext';
import { resolveProviderName, sameProviderName } from '@/lib/provider-alias';
import { decodeRouteCategory, categoryLabel as dynamicCategoryLabel } from '@/lib/product-categories';
import type { Product, ProductCategory } from '@/types/ppob';
import { PHONE_PURCHASE_KEY, readPurchasePhone } from '@/lib/phone-purchase';

const categories = new Set<ProductCategory>([
  'pulsa',
  'data',
  'voucher',
  'pln',
  'tagihan',
  'ewallet',
  'game',
]);

const categoryLabels: Record<ProductCategory, string> = {
  pulsa: 'Pulsa',
  data: 'Paket Data',
  voucher: 'Voucher',
  pln: 'Token Listrik',
  tagihan: 'Tagihan',
  ewallet: 'E-Wallet',
  game: 'Game',
};

const serviceBadges: { label: string; icon: LucideIcon; iconClass: string }[] = [
  { label: 'Proses cepat', icon: Zap, iconClass: 'text-amber-500' },
  { label: 'Jaminan aman', icon: ShieldCheck, iconClass: 'text-blue-600' },
  { label: 'Pembayaran aman & terpercaya', icon: CreditCard, iconClass: 'text-emerald-600' },
  { label: 'Buka 24 jam', icon: Clock3, iconClass: 'text-violet-500' },
];

const orderSteps: Record<ProductCategory, string[]> = {
  pulsa: [
    'Masukkan nomor handphone tujuan.',
    'Pilih nominal pulsa yang diinginkan.',
    'Pilih metode pembayaran, lalu selesaikan pembayaran.',
    'Pesanan diproses otomatis; status bisa dicek di halaman Cek Pesanan.',
  ],
  data: [
    'Masukkan nomor handphone tujuan.',
    'Pilih paket data yang diinginkan.',
    'Pilih metode pembayaran, lalu selesaikan pembayaran.',
    'Pesanan diproses otomatis; status bisa dicek di halaman Cek Pesanan.',
  ],
  voucher: [
    'Masukkan nomor handphone penerima notifikasi.',
    'Pilih voucher yang diinginkan.',
    'Pilih metode pembayaran, lalu selesaikan pembayaran.',
    'Kode voucher dikirim setelah pesanan berhasil.',
  ],
  ewallet: [
    'Masukkan nomor akun e-wallet tujuan.',
    'Pilih nominal saldo yang diinginkan.',
    'Pilih metode pembayaran, lalu selesaikan pembayaran.',
    'Saldo masuk otomatis; status bisa dicek di halaman Cek Pesanan.',
  ],
  game: [
    'Masukkan User ID; tambahkan Zone / Server ID bila game memerlukannya.',
    'Pilih nominal yang diinginkan.',
    'Pilih metode pembayaran, lalu selesaikan pembayaran.',
    'Pesanan diproses otomatis; status bisa dicek di halaman Cek Pesanan.',
  ],
  pln: [
    'Masukkan nomor meter / ID pelanggan.',
    'Pilih nominal token yang diinginkan.',
    'Pilih metode pembayaran, lalu selesaikan pembayaran.',
    'Nomor token dikirim setelah pesanan berhasil.',
  ],
  tagihan: [
    'Masukkan nomor pelanggan, lalu jalankan pengecekan tagihan.',
    'Periksa nama dan jumlah tagihan yang muncul.',
    'Pilih metode pembayaran, lalu selesaikan pembayaran.',
    'Pembayaran diteruskan ke penyedia layanan secara otomatis.',
  ],
};

// Vendor-fed categories (e.g. "Paket SMS & Telpon") have no bespoke guide, so
// they follow the phone top-up flow instead of crashing on a missing entry.
const defaultOrderSteps = orderSteps.pulsa;

function decodeRouteSegment(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function ProviderCheckoutPage() {
  const params = useParams<{ category: string; provider: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { products, role, catalogPending } = usePPOB();
  const routeCategory = decodeRouteCategory(params.category);
  const category = categories.has(routeCategory as ProductCategory) ||
    products.some((product) => product.customCategorySlug === routeCategory || product.category === routeCategory)
    ? routeCategory as ProductCategory
    : null;
  const providerName = decodeRouteSegment(params.provider);
  const initialSearch = searchParams.get('search')?.trim() ?? '';
  const directProductId = searchParams.get('productId');
  const directDestination = searchParams.get('destination');
  const isDirectFlashSale = searchParams.get('directFlashSale') === '1';
  const flashSaleOfferId = searchParams.get('flashSaleOfferId');
  const flashSalePriceExpectedValue = Number(searchParams.get('flashSalePriceExpected'));
  const directFlashSale = flashSaleOfferId && Number.isSafeInteger(flashSalePriceExpectedValue) && flashSalePriceExpectedValue > 0
    ? { offerId: flashSaleOfferId, expectedPrice: flashSalePriceExpectedValue }
    : undefined;
  const origin = searchParams.get('from');
  const returnTo = origin === 'home' ? '/' : origin === 'all' ? '/produk' : undefined;
  const providerProducts = useMemo(
    () => products.filter((product) =>
      product.status === 'active' &&
      ((product.customCategorySlug === routeCategory) ||
        (product.category === category && !product.customCategorySlug)) &&
      sameProviderName(
        resolveProviderName(product.operator, product.providerAlias, product.storefrontGroup),
        providerName,
      ),
    ),
    [category, products, providerName, routeCategory],
  );
  const provider = providerProducts[0];
  const providerLoading = catalogPending && !provider;
  const categoryName = category ? categoryLabels[category] ?? dynamicCategoryLabel(category) : '';
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [destination, setDestination] = useState('');
  const phoneCategory = category === 'pulsa' || category === 'data';
  const phonePurchaseKey = `${category ?? ''}:${providerName}`;
  const [verifiedPhonePurchase, setVerifiedPhonePurchase] = useState<{ key: string; number: string } | null>(null);
  useEffect(() => {
    if (!phoneCategory || !category || directDestination || isDirectFlashSale) return;
    let savedNumber = '';
    try {
      savedNumber = readPurchasePhone(
        sessionStorage.getItem(PHONE_PURCHASE_KEY),
        category,
        providerName,
      );
    } catch {
      savedNumber = '';
    }
    // Direct navigation must remain behind the phone gate until the tab-local
    // handoff is verified on the client.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDestination(savedNumber);
    setVerifiedPhonePurchase({ key: phonePurchaseKey, number: savedNumber });
  }, [category, directDestination, isDirectFlashSale, phoneCategory, phonePurchaseKey, providerName]);
  const phonePurchaseReady = !phoneCategory || isDirectFlashSale || Boolean(directDestination) ||
    (verifiedPhonePurchase?.key === phonePurchaseKey && Boolean(verifiedPhonePurchase.number));
  const [customerName, setCustomerName] = useState<string | undefined>();
  const [serverZoneId, setServerZoneId] = useState<string | undefined>();
  const [orderOpen, setOrderOpen, orderVisited] = useDeferredModal();
  const [isAuthOpen, setIsAuthOpen, authVisited] = useDeferredModal();
  const [isDepositOpen, setIsDepositOpen, depositVisited] = useDeferredModal();
  const [shareCopied, setShareCopied] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const selectedPrice = selectedProduct
    ? role === 'agent'
      ? selectedProduct.sellPriceAgent
      : selectedProduct.sellPriceUser
    : 0;

  const shareProvider = async () => {
    const shareData = {
      title: `${category ? categoryName : 'Game'} ${providerName}`,
      text: `Lihat produk ${providerName}`,
      url: window.location.href,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(shareData.url);
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 2000);
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(shareData.url);
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 2000);
      } catch {
        setShareCopied(false);
      }
    }
  };

  const handleSelectProduct = (
    product: Product,
    target: string,
    customer?: string,
    zone?: string,
  ) => {
    setSelectedProduct(product);
    setDestination(target);
    setCustomerName(customer);
    setServerZoneId(zone);
    if (directFlashSale && product.id === directProductId) setOrderOpen(true);
  };

  if (!category) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-slate-900">Kategori tidak ditemukan</h1>
        <Link href="/" className="mt-4 inline-flex text-sm font-semibold text-sky-700">
          Kembali ke katalog
        </Link>
      </main>
    );
  }

  if (phoneCategory && !phonePurchaseReady && !isDirectFlashSale) {
    return (
      <div className="min-h-screen bg-slate-50/60 font-sans text-slate-900">
        <Header
          activeTab="home"
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenOrders={() => router.push('/cek-pesanan')}
          onOpenDeposit={() => setIsDepositOpen(true)}
          mobileBack
          onBack={returnTo ? () => router.push(returnTo) : undefined}
          backFallback={returnTo ?? `/produk/${encodeURIComponent(category)}`}
        />
        <main className="mx-auto w-full max-w-xl px-4 py-8">
          <h1 className="mb-4 text-xl font-bold text-slate-900">Masukkan nomor tujuan</h1>
          <PhonePurchaseDrawer category={category} />
        </main>
        <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />
        <DepositModal open={isDepositOpen} onOpenChange={setIsDepositOpen} />
      </div>
    );
  }


  return (
    <div className="flex min-h-screen flex-col bg-white pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-0">
      <Header
        activeTab="home"
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenOrders={() => router.push('/cek-pesanan')}
        onOpenDeposit={() => setIsDepositOpen(true)}
        mobileBack
        onBack={isDirectFlashSale ? () => router.push('/') : returnTo ? () => router.push(returnTo) : undefined}
        backFallback={isDirectFlashSale ? '/' : returnTo ?? (category ? `/produk/${encodeURIComponent(category)}` : '/produk')}
      />

      <div className="relative flex flex-1 flex-col">
        <div className="relative h-64 w-full overflow-hidden bg-slate-100 sm:h-72 lg:h-80">
          {providerLoading ? (
            <div aria-hidden="true" className="h-full w-full animate-pulse bg-slate-200" />
          ) : provider?.providerCoverUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={provider.providerCoverUrl}
                alt={`Sampul ${providerName}`}
                className="h-full w-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-white via-white/70 to-transparent dark:from-zinc-950 dark:via-zinc-950/70"
              />
            </>
          ) : (
            <>
              <div className="absolute inset-0 bg-gradient-to-br from-sky-600 via-blue-700 to-slate-900" />
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.55)_1px,transparent_1px)] [background-size:18px_18px]"
              />
            </>
          )}
        </div>

        <main className="relative mx-auto -mt-24 w-full max-w-6xl flex-1 px-4 pb-6 sm:-mt-32 sm:px-6 sm:pb-8">
          {providerLoading ? (
            <section aria-label="Memuat provider" className="mb-8 min-h-40 animate-pulse rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
              <div className="h-6 w-40 rounded bg-slate-200" />
              <div className="mt-3 h-4 w-24 rounded bg-slate-200" />
              <div className="mt-5 h-9 w-full rounded-lg bg-slate-100" />
            </section>
          ) : (
          <section className="relative mb-8 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 pb-12 shadow-lg sm:p-5 sm:pb-16">
            <div className="flex items-start gap-3 sm:gap-4">
              <span className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border-4 border-white bg-white shadow-md sm:h-28 sm:w-28">
                <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[0.6rem]">
                  {provider?.providerIconUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={provider.providerIconUrl}
                      alt={`Ikon ${providerName}`}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="text-2xl font-bold text-sky-700" aria-hidden="true">
                      {providerName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </span>
              </span>

              <div className="min-w-0 flex-1">
                <h1 className="pr-10 text-2xl font-bold leading-tight text-slate-900 sm:pr-12 sm:text-3xl">{providerName}</h1>
                <p className="mt-0.5 text-sm text-slate-500">{categoryName}</p>
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-sm">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  100% Legal &amp; Aman
                </p>
                {/* Chips stay a single scrollable line on mobile so the card never grows tall. */}
                <div className="mt-3 flex gap-2 overflow-x-auto pb-1 pr-24 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-x-visible sm:pr-0">
                  {serviceBadges.map(({ label, icon: Icon, iconClass }) => (
                    <span
                      key={label}
                      className="inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 sm:min-h-9 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
                    >
                      <Icon className={`h-3 w-3 ${iconClass}`} aria-hidden="true" />
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={shareProvider}
              aria-label={shareCopied ? 'Tautan disalin' : 'Bagikan halaman produk'}
              className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full text-emerald-700 transition hover:bg-emerald-50 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {shareCopied ? <Check className="h-5 w-5" aria-hidden="true" /> : <Share2 className="h-5 w-5" aria-hidden="true" />}
            </button>

            <button
              type="button"
              onClick={() => setGuideOpen((open) => !open)}
              aria-expanded={guideOpen}
              aria-controls="provider-order-guide"
              className="absolute bottom-0 right-0 inline-flex h-9 items-center gap-1 rounded-tl-lg rounded-br-2xl bg-emerald-700 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:h-12 sm:gap-1.5 sm:px-6 sm:text-sm"
            >
              Detail
              <ChevronDown
                className={`h-4 w-4 transition-transform ${guideOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            <div
              id="provider-order-guide"
              hidden={!guideOpen}
              className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Cara pesan {categoryName} {providerName}
              </h2>
              {provider?.providerDescription?.trim() ? (
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">
                  {provider.providerDescription}
                </p>
              ) : (
                <ol className="mt-2 space-y-1.5 text-sm text-slate-600">
                  {(orderSteps[category] ?? defaultOrderSteps).map((step, index) => (
                    <li key={step} className="flex gap-2">
                      <span className="font-semibold text-emerald-700">{index + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

          </section>
          )}

          {providerLoading ? (
            <section aria-hidden="true" className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm animate-pulse">
              <div className="h-5 w-36 rounded bg-slate-200" />
              <div className="h-20 rounded-lg bg-slate-100" />
              <div className="h-20 rounded-lg bg-slate-100" />
            </section>
          ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0">
            {providerProducts.length === 0 ? (
              <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <p className="font-semibold text-slate-800">Layanan ini sedang tidak tersedia</p>
                <p className="mt-1 text-sm text-slate-500">
                  Produk {providerName} mungkin dinonaktifkan atau sudah tidak tersedia.
                </p>
                <Button className="mt-4" variant="outline" onClick={() => router.push('/')}>
                  Kembali ke katalog
                </Button>
              </section>
            ) : (
              <ProductCatalog
                key={`${category}:${providerName}`}
                view="provider"
                initialCategory={category}
                initialOperator={providerName}
                initialSearch={initialSearch}
                directProductId={directProductId ?? undefined}
                directDestination={phoneCategory
                  ? directDestination ?? verifiedPhonePurchase?.number
                  : directDestination ?? undefined}
                onDestinationChange={setDestination}
                directFlashSalePriceExpected={directFlashSale?.expectedPrice}
                directFlashSaleActive={Boolean(directFlashSale)}
                onRequireAuth={() => setIsAuthOpen(true)}
                onSelectProduct={handleSelectProduct}
                selectedProductId={selectedProduct?.id}
              />
            )}
          </div>
          <aside className="hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-5 lg:block">
            <h2 className="mb-4 text-base font-bold text-slate-900">Detail Pesanan</h2>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">{categoryName}</dt>
                <dd className="text-right font-semibold text-slate-800">{providerName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Produk</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {selectedProduct?.name ?? 'Pilih nominal terlebih dahulu'}
                </dd>
              </div>
              {destination && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Tujuan</dt>
                  <dd className="max-w-[65%] break-all text-right font-mono text-xs font-medium text-slate-800">
                    {destination}{serverZoneId ? ` (${serverZoneId})` : ''}
                  </dd>
                </div>
              )}
              <div className="border-t border-slate-200 pt-3">
                <div className="flex justify-between gap-3">
                  <dt className="font-semibold text-slate-700">Total Bayar</dt>
                  <dd className="font-bold text-sky-700">
                    Rp {selectedPrice.toLocaleString('id-ID')}
                  </dd>
                </div>
              </div>
            </dl>
            <Button
              className="mt-4 w-full bg-sky-600 text-white hover:bg-sky-700"
              onClick={() => setOrderOpen(true)}
              disabled={!selectedProduct}
            >
              {selectedProduct ? 'Lanjut pembayaran' : 'Lengkapi Data'}
              {selectedProduct && <ArrowRight className="ml-1.5 h-4 w-4" />}
            </Button>
            <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500">
              Pastikan data tujuan benar sebelum melanjutkan pesanan.
            </p>
          </aside>
        </div>
          )}
        </main>
      </div>

      {selectedProduct ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500">{selectedProduct.name}</p>
              <p className="font-bold text-slate-900">
                Rp {selectedPrice.toLocaleString('id-ID')}
              </p>
            </div>
            <Button
              onClick={() => setOrderOpen(true)}
              className="shrink-0 rounded-xl bg-sky-600 px-5 text-white hover:bg-sky-700"
            >
              Bayar
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        <BottomNav
          activeTab="home"
          setActiveTab={() => {}}
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenDeposit={() => setIsDepositOpen(true)}
          onOpenHome={() => router.push('/')}
          onOpenOrders={() => router.push('/cek-pesanan')}
          position="static"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden"
        />
      )}

      {orderVisited && (
        <DirectOrderModal
          open={orderOpen}
          onOpenChange={(nextOpen) => {
            setOrderOpen(nextOpen);
            if (!nextOpen && directFlashSale) router.replace('/');
          }}
          onRequireAuth={() => setIsAuthOpen(true)}
          product={selectedProduct}
          destination={destination}
          destinationEditable={Boolean(directFlashSale)}
          customerName={customerName}
          serverZoneId={serverZoneId}
          flashSale={directFlashSale}
        />
      )}
      {authVisited && <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />}
      {depositVisited && <DepositModal open={isDepositOpen} onOpenChange={setIsDepositOpen} />}
    </div>
  );
}
