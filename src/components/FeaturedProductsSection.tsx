'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, FileText, Flame, Gamepad2, LayoutGrid, Smartphone, Ticket, Wallet, Wifi, Zap } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { usePPOB } from '@/context/PPOBContext';
import { Card } from '@/components/ui/card';
import BillInquiryFlow from '@/components/BillInquiryFlow';
import { Skeleton } from '@/components/ui/skeleton';
import { featuredProviderKey, selectFeaturedProviders, type FeaturedSelection } from '@/lib/featured-selection';
import type { CatalogProduct, ProductCategory } from '@/types/ppob';

interface FeaturedProvider {
  category: ProductCategory;
  operator: string;
  product: CatalogProduct;
  productCount: number;
  fromPrice: number;
}

const categoryOrder: ProductCategory[] = [
  'game',
  'pulsa',
  'data',
  'ewallet',
  'voucher',
  'pln',
  'tagihan',
];

const categoryIcons: Partial<Record<ProductCategory, LucideIcon>> = {
  pulsa: Smartphone,
  data: Wifi,
  voucher: Ticket,
  ewallet: Wallet,
  game: Gamepad2,
  pln: Zap,
  tagihan: FileText,
};

function categoryRank(category: ProductCategory) {
  const index = categoryOrder.indexOf(category);
  return index === -1 ? categoryOrder.length : index;
}

function formatCurrency(amount: number) {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export default function FeaturedProductsSection() {
  const { products, role, catalogPending } = usePPOB();
  const router = useRouter();
  const [featured, setFeatured] = useState<FeaturedSelection | 'error' | null>(null);
  const [profitOperators, setProfitOperators] = useState<string[]>([]);
  const [selectedPostpaidProduct, setSelectedPostpaidProduct] = useState<CatalogProduct | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/featured-products', { cache: 'no-store', signal: controller.signal })
      .then(async (response): Promise<FeaturedSelection> => {
        const body = await response.json() as { featured?: unknown; mode?: unknown; profitProductOperators?: unknown; error?: string };
        const { mode } = body;
        const profitProductOperators = Array.isArray(body.profitProductOperators)
          ? body.profitProductOperators.filter((operator): operator is string => typeof operator === 'string')
          : [];
        if (!response.ok || !Array.isArray(body.featured) ||
            (mode !== 'off' && mode !== 'auto' && mode !== 'manual' && mode !== 'semi')) {
          throw new Error(body.error ?? 'Produk unggulan gagal dimuat.');
        }
        return {
          mode,
          profitProductOperators,
          rows: body.featured.filter((row): row is { category: ProductCategory; operator: string } =>
            typeof row === 'object' &&
            row !== null &&
            categoryOrder.includes((row as { category?: unknown }).category as ProductCategory) &&
            typeof (row as { operator?: unknown }).operator === 'string',
          ),
        };
      })
      .then((result) => {
        if (!controller.signal.aborted) {
          setFeatured(result);
          setProfitOperators(result.profitProductOperators ?? []);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFeatured('error');
      });
    return () => controller.abort();
  }, []);

  const featuredProviders = useMemo(() => {
    if (!featured || featured === 'error' || catalogPending) return [];
    const grouped = new Map<string, FeaturedProvider>();
    products
      .filter((product) => product.status === 'active')
      .forEach((product) => {
        const key = featuredProviderKey(product);
        const price = role === 'agent'
          ? product.sellPriceAgent ?? product.sellPriceUser
          : product.sellPriceUser;
        const existing = grouped.get(key);
        if (existing) {
          existing.productCount += 1;
          if (price < existing.fromPrice) {
            existing.product = product;
            existing.fromPrice = price;
          }
          return;
        }
        grouped.set(key, {
          category: product.category,
          operator: product.operator.trim(),
          product,
          productCount: 1,
          fromPrice: price,
        });
      });
    const all = [...grouped.values()];
    const ranked = all
      .sort((a, b) =>
        categoryRank(a.category) - categoryRank(b.category) ||
        b.productCount - a.productCount ||
        a.operator.localeCompare(b.operator, 'id'),
    );
    return selectFeaturedProviders(featured, grouped, ranked);
  }, [catalogPending, featured, products, role]);

  const postpaidProviders = useMemo(() => {
    const grouped = new Map<string, CatalogProduct>();
    products
      .filter((product) => product.status === 'active' && product.productKind === 'postpaid' &&
        profitOperators.some((operator) => operator.toLocaleLowerCase('id-ID') === product.operator.toLocaleLowerCase('id-ID')))
      .forEach((product) => {
        const key = featuredProviderKey(product);
        if (!grouped.has(key)) grouped.set(key, product);
      });
    return [...grouped.values()].sort((a, b) => a.operator.localeCompare(b.operator, 'id'));
  }, [products, profitOperators]);

  const openProvider = (category: ProductCategory, operator: string) => {
    router.push(
      `/checkout/${encodeURIComponent(category)}/${encodeURIComponent(operator)}`,
    );
  };

  const featuredMode = featured && featured !== 'error' ? featured.mode : null;
  if (featuredMode === 'off' && postpaidProviders.length === 0) return null;
  const hideFeatured = featuredMode === 'off' || (
    !catalogPending && featuredMode === 'manual' && featuredProviders.length === 0
  );

  return (
    <div className="space-y-6">
      {postpaidProviders.length > 0 && (
        <Card className="rounded-2xl p-3 sm:p-4">
          <section aria-labelledby="profit-products-heading" className="space-y-4">
            <div>
              <h2 id="profit-products-heading" className="text-sm font-bold uppercase tracking-[0.16em] text-slate-800">Produk Cuan</h2>
              <p className="mt-1 text-xs text-slate-500">Pilih penyedia pascabayar untuk cek tagihan.</p>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {postpaidProviders.map((product) => {
                              const imageUrl = product.providerIconUrl;
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => setSelectedPostpaidProduct(product)}
                    className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-center transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imageUrl} alt="" className="h-12 w-12 rounded-xl object-cover" />
                    ) : (
                      <FileText className="h-10 w-10 text-blue-700" aria-hidden="true" />
                    )}
                    <span className="line-clamp-2 text-xs font-semibold text-slate-700">{product.operator}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </Card>
      )}
      {selectedPostpaidProduct && (
        <Card className="rounded-2xl p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="font-semibold text-slate-900">{selectedPostpaidProduct.operator}</h3>
            <button type="button" onClick={() => setSelectedPostpaidProduct(null)} className="min-h-11 rounded-lg px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">Tutup</button>
          </div>
          <BillInquiryFlow
            key={selectedPostpaidProduct.id}
            products={[selectedPostpaidProduct]}
            onRequireAuth={() => router.push('/profile')}
          />
        </Card>
      )}
      {!hideFeatured && (
        <Card className="rounded-2xl p-3 sm:p-4">
          <section aria-labelledby="popular-products-heading" className="space-y-3">
            <div>
              <div className="flex items-center gap-2 text-orange-600">
                <Flame className="h-4 w-4" aria-hidden="true" />
                <h2
                id="popular-products-heading"
                className="text-sm font-bold uppercase tracking-[0.16em] text-slate-800"
                >
                Produk Populer
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Sorotan layanan dari katalog aktif.
              </p>
            </div>

            {featured === 'error' ? (
              <p role="status" className="text-sm text-slate-500">Produk populer gagal dimuat.</p>
            ) : catalogPending || !featured ? (
              <div className="grid auto-rows-fr grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-5">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className={`liquid-surface flex min-h-[112px] flex-col items-center justify-center gap-1 rounded-2xl border border-white/80 bg-white/55 p-2 text-center sm:min-h-[5.5rem] sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-3 sm:text-left ${index >= 5 ? 'lg:hidden' : ''}`}
                  >
                    <Skeleton className="h-9 w-9 rounded-xl sm:h-14 sm:w-14" />
                    <div className="w-full space-y-2">
                      <Skeleton className="h-3.5 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : featuredProviders.length ? (
              <div className="grid auto-rows-fr grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-5">
                {featuredProviders.map(({ category, operator, product, productCount, fromPrice }, index) => {
                  const Icon = categoryIcons[category] ?? LayoutGrid;
                  const imageUrl = product.providerIconUrl;
                  return (
                    <button
                      key={`${category}:${operator}`}
                      type="button"
                      onClick={() => openProvider(category, operator)}
                      className={`liquid-surface group flex min-h-[112px] w-full min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border border-white/80 bg-white/55 p-2 text-center shadow-[0_12px_35px_-25px_rgba(56,189,248,0.22)] backdrop-blur-xl transition hover:border-blue-200 hover:bg-white/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:min-h-[5.5rem] sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-3 sm:text-left ${index >= 5 ? 'lg:hidden' : ''}`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl text-cyan-700 sm:h-14 sm:w-14">
                        {imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={imageUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Icon className="h-6 w-6" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 w-full flex-1">
                        <span className="block truncate text-[11px] font-semibold text-slate-900 sm:text-sm">
                          {operator}
                        </span>
                        <span className="mt-1 block text-[10px] leading-snug text-slate-500 sm:text-[11px]">
                          {productCount} pilihan · mulai {formatCurrency(fromPrice)}
                        </span>
                      </span>
                      <ChevronRight className="hidden h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 sm:block" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="liquid-surface rounded-2xl border border-dashed border-white/80 bg-white/45 p-6 text-center text-sm text-slate-500">
                Produk populer akan tampil setelah layanan aktif tersedia.
              </div>
            )}
          </section>
        </Card>
      )}
    </div>
  );
}
