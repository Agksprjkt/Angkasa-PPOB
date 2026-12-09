'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  FileText,
  Gamepad2,
  Smartphone,
  Ticket,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Header from '@/components/Header';
import BottomNav from '@/components/BottomNav';
import AuthModal from '@/components/AuthModal';
import DepositModal from '@/components/DepositModal';
import { Skeleton } from '@/components/ui/skeleton';
import ProviderCard from '@/components/ProviderCard';
import { providerGroupKey, resolveProviderName } from '@/lib/provider-alias';
import { usePPOB } from '@/context/PPOBContext';
import type { ProductCategory } from '@/types/ppob';

const categoryOrder: ProductCategory[] = [
  'game',
  'voucher',
  'pulsa',
  'data',
  'pln',
  'tagihan',
  'ewallet',
];

const categoryLabels: Record<ProductCategory, string> = {
  pulsa: 'Pulsa',
  data: 'Paket Data',
  voucher: 'Voucher',
  ewallet: 'E-Wallet',
  game: 'Top Up',
  pln: 'Token Listrik',
  tagihan: 'Tagihan',
};

const categoryIcons: Record<ProductCategory, LucideIcon> = {
  pulsa: Smartphone,
  data: Wifi,
  voucher: Ticket,
  ewallet: Wallet,
  game: Gamepad2,
  pln: Zap,
  tagihan: FileText,
};

const BATCH_SIZE = 18;

type Provider = {
  key: string;
  category: ProductCategory;
  operator: string;
  count: number;
  fromPrice: number;
  iconUrl: string | null;
};

function formatCurrency(amount: number) {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export default function AllProductsPage() {
  const router = useRouter();
  const { products, role, catalogPending, isGuest, authPending } = usePPOB();
  const [visible, setVisible] = useState<Record<string, number>>({});
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isDepositOpen, setIsDepositOpen] = useState(false);

  const sections = useMemo(() => {
    const groups = new Map<string, Provider>();
    products
      .filter((product) => product.status === 'active')
      .forEach((product) => {
        // Same grouping as the homepage so vendor aliases merge into one card.
        const key = providerGroupKey(
          product.category,
          product.operator,
          product.providerAlias,
          product.storefrontGroup,
        );
        const price = role === 'agent'
          ? product.sellPriceAgent ?? product.sellPriceUser
          : product.sellPriceUser;
        const existing = groups.get(key);
        if (existing) {
          existing.count += 1;
          existing.fromPrice = Math.min(existing.fromPrice, price);
          existing.iconUrl ??= product.providerCoverUrl ?? product.providerIconUrl ?? null;
          return;
        }
        groups.set(key, {
          key,
          category: product.category,
          operator: resolveProviderName(
            product.operator,
            product.providerAlias,
            product.storefrontGroup,
          ),
          count: 1,
          fromPrice: price,
          iconUrl: product.providerCoverUrl ?? product.providerIconUrl ?? null,
        });
      });

    return categoryOrder
      .map((category) => ({
        category,
        label: categoryLabels[category],
        items: [...groups.values()]
          .filter((group) => group.category === category)
          .sort((a, b) => a.operator.localeCompare(b.operator, 'id')),
      }))
      .filter((section) => section.items.length > 0);
  }, [products, role]);

  const dashboardPath = role === 'admin'
    ? '/admin'
    : role === 'agent'
      ? '/agent'
      : '/dashboard';

  return (
    <div className="min-h-screen bg-transparent font-sans text-slate-900">
      <div className="relative flex min-h-screen flex-col pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-10">
        <Header
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenHome={() => router.push('/')}
          onOpenOrders={() => router.push('/cek-pesanan')}
          onOpenLegal={() => router.push('/legal')}
          onOpenDeposit={() =>
            isGuest || authPending ? setIsAuthOpen(true) : setIsDepositOpen(true)
          }
          showDesktopNavigation
          activeTab="home"
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Semua produk</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Semua layanan aktif, dikelompokkan per kategori.
                </p>
              </div>
              <Link
                href="/"
                className="-my-3 inline-flex min-h-11 items-center py-3 text-sm font-semibold text-blue-700 hover:text-blue-800"
              >
                Kembali ke beranda
              </Link>
            </div>

            {catalogPending ? (
              <div className="space-y-8">
                {Array.from({ length: 2 }).map((_, sectionIndex) => (
                  <section key={sectionIndex} className="space-y-4">
                    <Skeleton className="h-5 w-32" />
                    <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6">
                      {Array.from({ length: 12 }).map((__, index) => (
                        <div
                          key={index}
                          className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/60"
                        >
                          <Skeleton className="aspect-square w-full rounded-none sm:aspect-[4/5]" />
                          <div className="space-y-1.5 p-2 sm:p-2.5">
                            <Skeleton className="h-3 w-4/5" />
                            <Skeleton className="h-2.5 w-1/2" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : sections.length === 0 ? (
              <div className="liquid-surface rounded-2xl border border-dashed border-slate-300 bg-white/60 p-10 text-center">
                <p className="text-sm font-semibold text-slate-700">Belum ada layanan</p>
                <p className="mt-1 text-xs text-slate-500">
                  Layanan aktif akan tampil di sini setelah disiapkan admin.
                </p>
              </div>
            ) : (
              sections.map(({ category, label, items }) => {
                const Icon = categoryIcons[category];
                const shownCount = Math.min(visible[category] ?? BATCH_SIZE, items.length);
                const shown = items.slice(0, shownCount);
                const hasMore = items.length > shownCount;
                return (
                  <section
                    key={category}
                    aria-labelledby={`section-${category}`}
                    className="scroll-mt-24 space-y-4"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h2
                        id={`section-${category}`}
                        className="text-base font-bold text-slate-900 sm:text-lg"
                      >
                        {label}
                      </h2>
                      <span className="ml-auto text-xs text-slate-500">
                        {shown.length} dari {items.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6">
                      {shown.map(({ key, operator, count, fromPrice, iconUrl }) => (
                        <ProviderCard
                          key={key}
                          name={operator}
                          count={count}
                          fromPrice={formatCurrency(fromPrice)}
                          imageUrl={iconUrl}
                          icon={<Icon className="h-7 w-7" aria-hidden="true" />}
                          portrait={category === 'game'}
                          href={`/checkout/${encodeURIComponent(category)}/${encodeURIComponent(operator)}`}
                        />
                      ))}
                    </div>

                    {hasMore && (
                      <button
                        type="button"
                        onClick={() =>
                          setVisible((current) => ({
                            ...current,
                            [category]: shownCount + BATCH_SIZE,
                          }))
                        }
                        className="min-h-11 w-full rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition hover:border-blue-200 hover:text-blue-700"
                      >
                        Tampilkan lainnya ({items.length - shownCount} lagi)
                      </button>
                    )}
                  </section>
                );
              })
            )}
          </div>
        </main>

        <BottomNav
          activeTab="home"
          setActiveTab={() => {}}
          className="lg:hidden"
          onOpenHome={() => router.push('/')}
          onOpenPromo={() => router.push('/promo')}
          onOpenOrders={() => router.push('/cek-pesanan')}
          onOpenAccount={() => router.push(dashboardPath)}
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenDeposit={() => setIsDepositOpen(true)}
        />
        <AuthModal open={isAuthOpen} onOpenChange={setIsAuthOpen} />
        <DepositModal open={isDepositOpen} onOpenChange={setIsDepositOpen} />
      </div>
    </div>
  );
}
