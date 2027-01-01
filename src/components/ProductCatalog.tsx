'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { usePPOB } from '@/context/PPOBContext';
import { CatalogProduct, Product, ProductCategory } from '@/types/ppob';
import { vendorBadgeOf } from '@/lib/vendor-registry';
import {
  isProductInProviderGroup,
  providerGroupKey,
  resolveProviderName,
  sameProviderName,
} from '@/lib/provider-alias';
import { Card, CardContent } from '@/components/ui/card';
import PhonePurchaseDrawer from '@/components/PhonePurchaseDrawer';
import { PHONE_PURCHASE_KEY, phoneProviders, readPurchasePhone } from '@/lib/phone-purchase';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  gameRequiresServerZone,
  hasGenericDestination,
  isPhoneDestinationCategory,
  normalizeOrderDestination,
} from '@/lib/order-input-validation';
import { detectMobileOperator, normalizeMobileNumber } from '@/lib/phone';
import { resolveStoredVariant } from '@/lib/product-variant';
import ProductTypeFilters from '@/components/ProductTypeFilters';
import { getGameProductGroup, buildGameProductGroups } from '@/lib/game-product-group';
import { sortStorefrontProducts } from '@/lib/storefront-product-order';
import { groupAndSortDataProducts, parseDataProduct } from '@/lib/data-product-order';
import { activeProductCategories, categoryLabel as dynamicCategoryLabel } from '@/lib/product-categories';
import { isPostpaidCategory, isPostpaidProduct, postpaidCategoriesOf } from '@/lib/product-kind';
import { discountPercent } from '@/lib/product-pricing';
import BillInquiryFlow from '@/components/BillInquiryFlow';
import ProviderCard from '@/components/ProviderCard';
import {
  Smartphone,
  Wifi,
  Ticket,
  Zap,
  FileText,
  Wallet,
  Gamepad2,
  Search,
  Sparkles,
  HelpCircle,
  LayoutGrid,
} from 'lucide-react';

interface ProductCatalogProps {
  view?: 'browse' | 'provider';
  showCategoryPicker?: boolean;
  initialCategory?: ProductCategory;
  initialSearch?: string;
  initialOperator?: string;
  promoOnly?: boolean;
  onCategoryChange?: (category: ProductCategory) => void;
  // Postpaid needs a logged-in buyer before it can quote a bill.
  onRequireAuth?: () => void;
  onSelectProduct?: (
    product: Product,
    destination: string,
    customerName?: string,
    serverZoneId?: string
  ) => void;
  selectedProductId?: string;
  directProductId?: string;
  directDestination?: string;
  onDestinationChange?: (destination: string) => void;
  directFlashSalePriceExpected?: number;
  directFlashSaleActive?: boolean;
}

const categoryLabels: Record<string, string> = {
  pulsa: 'Pulsa',
  data: 'Paket Data',
  voucher: 'Voucher',
  ewallet: 'E-Wallet',
  game: 'Game',
  pln: 'Token Listrik',
  tagihan: 'Tagihan',
};

const categoryIcons: Record<string, typeof Smartphone> = {
  pulsa: Smartphone,
  data: Wifi,
  voucher: Ticket,
  ewallet: Wallet,
  game: Gamepad2,
  pln: Zap,
  tagihan: FileText,
};

const categoryOrder: ProductCategory[] = [
  'pulsa',
  'data',
  'voucher',
  'ewallet',
  'game',
  'pln',
  'tagihan',
];

const categoryStyles: Record<string, { active: string; icon: string }> = {
  pulsa: {
    active: 'border-sky-100 bg-sky-50 text-sky-700',
    icon: 'text-blue-600',
  },
  data: {
    active: 'border-cyan-100 bg-cyan-50 text-cyan-700',
    icon: 'text-cyan-600',
  },
  voucher: {
    active: 'border-sky-100 bg-sky-50 text-sky-700',
    icon: 'text-sky-600',
  },
  ewallet: {
    active: 'border-emerald-100 bg-emerald-50 text-emerald-700',
    icon: 'text-emerald-600',
  },
  game: {
    active: 'border-blue-100 bg-blue-50 text-blue-700',
    icon: 'text-blue-600',
  },
  pln: {
    active: 'border-amber-100 bg-amber-50 text-amber-700',
    icon: 'text-amber-600',
  },
  tagihan: {
    active: 'border-rose-100 bg-rose-50 text-rose-700',
    icon: 'text-rose-600',
  },
};

export default function ProductCatalog({
  view = 'browse',
  showCategoryPicker = true,
  initialCategory = 'pulsa',
  initialSearch = '',
  initialOperator,
  promoOnly = false,
  onCategoryChange,
  onRequireAuth,
  onSelectProduct,
  selectedProductId,
  directProductId,
  directDestination,
  onDestinationChange,
  directFlashSalePriceExpected,
  directFlashSaleActive = false,
}: ProductCatalogProps) {
  const { products, role, catalogPending } = usePPOB();
  const router = useRouter();

  const [activeCategory, setActiveCategory] = useState<ProductCategory>(initialCategory);
  const [customCategories, setCustomCategories] = useState<{ slug: string; name: string }[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/custom-categories', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.json())
      .then((body: { categories?: { slug: string; name: string }[] }) => setCustomCategories(body.categories ?? []))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const availableCategories = useMemo(() => [...new Set([
    ...categoryOrder,
    ...activeProductCategories(products),
  ])], [products]);
  const [destinationNumber, setDestinationNumber] = useState('');
  useEffect(() => {
    if (view !== 'provider' || !initialOperator || !['pulsa', 'data'].includes(initialCategory)) return;
    try {
      const number = readPurchasePhone(sessionStorage.getItem(PHONE_PURCHASE_KEY), initialCategory, initialOperator);
      // Hydrate tab-local checkout data only after mounting, never during SSR.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (number) setDestinationNumber(number);
    } catch {
      // Direct checkout remains usable when browser storage is unavailable.
    }
  }, [view, initialCategory, initialOperator]);
  const [selectedOperator, setSelectedOperator] = useState<string>(initialOperator ?? 'All');

  // Game Specific Inputs
  const [gameUserId, setGameUserId] = useState('');
  const [gameZoneId, setGameZoneId] = useState('');
  const [gameInputError, setGameInputError] = useState('');
  const [selectedGame, setSelectedGame] = useState(initialOperator ?? 'All');

  // E-Wallet Specific Inputs
  const [selectedEwallet, setSelectedEwallet] = useState(initialOperator ?? 'All');

  // PLN Inquiry State
  const [plnMeterNumber, setPlnMeterNumber] = useState('');
  const [plnValidatedNumber, setPlnValidatedNumber] = useState('');
  const [plnValidationError, setPlnValidationError] = useState('');

  const [productSearch, setProductSearch] = useState(initialSearch);
  const directSelectionApplied = React.useRef(false);
  const updateDestination = (value: string) => {
    setDestinationNumber(value);
    onDestinationChange?.(value);
  };

  useEffect(() => {
    if (!directProductId || directSelectionApplied.current || catalogPending || !onSelectProduct ||
      (!directFlashSaleActive && ['pulsa', 'data'].includes(initialCategory) && !directDestination && !destinationNumber)) return;
    const product = products.find((item) => item.id === directProductId && item.status === 'active');
    if (!product) return;
    directSelectionApplied.current = true;
    onSelectProduct(
      {
        ...product,
        sellPriceUser: directFlashSaleActive && directFlashSalePriceExpected !== undefined
          ? directFlashSalePriceExpected
          : product.sellPriceUser,
        sellPriceAgent: directFlashSaleActive && directFlashSalePriceExpected !== undefined
          ? directFlashSalePriceExpected
          : product.sellPriceAgent ?? product.sellPriceUser,
      },
      directDestination || destinationNumber,
    );
  }, [catalogPending, directDestination, directFlashSaleActive, directFlashSalePriceExpected, directProductId, initialCategory, onSelectProduct, products, destinationNumber]);
  const [selectedGameProductGroup, setSelectedGameProductGroup] = useState('Semua');
  const [selectedVariant, setSelectedVariant] = useState('Semua');

  // Auto-detect Telco Operator from Phone Prefix. The list lives in lib/phone so
  // the checkout warning and the filter pills agree on one source.
  const detectedOperatorFromNumber = useMemo(
    () => detectMobileOperator(destinationNumber),
    [destinationNumber],
  );

  useEffect(() => {
    const meterNumber = plnMeterNumber.trim();
    if (!meterNumber) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setPlnValidatedNumber('');
      setPlnValidationError('');
      void fetch('/api/orders/validate-pln', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meterNumber }),
        signal: controller.signal,
      })
        .then(async (response) => {
          const result = await response.json() as { valid?: boolean; error?: string };
          if (!response.ok || result.valid !== true) {
            setPlnValidationError(
              result.error === 'INVALID_PLN_METER_NUMBER'
                ? 'Nomor meter / ID pelanggan harus terdiri dari 9–16 digit.'
                : 'Validasi nomor PLN gagal. Coba lagi.',
            );
            return;
          }
          setPlnValidatedNumber(meterNumber);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          setPlnValidationError('Validasi backend tidak tersedia. Coba lagi.');
        });
    }, 350);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [plnMeterNumber]);

  const availableOperators = useMemo(
    () => [...new Set(
      products
        .filter((product) => product.status === 'active' && (product.category === activeCategory || product.customCategorySlug === activeCategory) && product.productKind !== 'postpaid')
        .map((product) => resolveProviderName(
          product.operator,
          product.providerAlias,
          product.storefrontGroup,
        ))
        .filter(Boolean),
    )].sort((a, b) => a.localeCompare(b, 'id')),
    [products, activeCategory],
  );
  const detectedProviders = detectedOperatorFromNumber
    ? phoneProviders(products, activeCategory, detectedOperatorFromNumber) : [];
  const detectedOperator = detectedProviders.length === 1 ? detectedProviders[0] : null;
  // Only warn when the buyer has effectively chosen a provider: an untouched
  // "All" filter is not a choice, and the mismatch is already visible in the pills.
  const operatorMismatch = (() => {
    if (!isPhoneDestinationCategory(activeCategory) || !detectedOperator) return null;
    const chosen = selectedOperator !== 'All' ? selectedOperator : initialOperator;
    if (!chosen || sameProviderName(chosen, detectedOperator)) return null;
    return { detected: detectedOperator, selected: chosen };
  })();
  const activeProvider = activeCategory === 'pulsa' || activeCategory === 'data' || activeCategory === 'voucher'
    ? selectedOperator !== 'All' ? selectedOperator : detectedOperator
    : null;
  const availableEwallets = useMemo(
    () => [...new Set(products
      .filter((product) => product.status === 'active' && product.category === 'ewallet')
      .map((product) => resolveProviderName(
        product.operator,
        product.providerAlias,
        product.storefrontGroup,
      ))
      .filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')),
    [products],
  );
  const availableGames = useMemo(
    () => [...new Set(products
      .filter((product) => product.status === 'active' && product.category === 'game')
      .map((product) => resolveProviderName(
        product.operator,
        product.providerAlias,
        product.storefrontGroup,
      ))
      .filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')),
    [products],
  );
  // Postpaid needs its own flow, so the billable products are collected once —
  // scoped to the category being viewed, otherwise the Pulsa page offered to
  // check a PLN bill.
  const postpaidCategories = useMemo(() => postpaidCategoriesOf(products), [products]);
  const isPostpaidView = isPostpaidCategory(activeCategory, postpaidCategories);
  const billProducts = useMemo(
    () => products.filter((product) =>
      product.status === 'active' &&
      isPostpaidProduct(product) &&
      (view !== 'provider' || !initialOperator || sameProviderName(
        resolveProviderName(product.operator, product.providerAlias, product.storefrontGroup),
        initialOperator,
      )) &&
      (product.customCategoryId
        ? product.customCategorySlug === activeCategory
        : product.category === activeCategory)),
    [products, activeCategory, view, initialOperator],
  );
  const regularBillProducts = useMemo(
    () => products.filter((product) =>
      product.status === 'active' && product.category === 'tagihan' && product.productKind !== 'postpaid' && !product.customCategoryId),
    [products],
  );

  // Product types ("Combo Lite", "FlexMax", …) come from the Digiflazz price
  // list, a keyword in the name, or an admin override. Products without a type
  // stay reachable through "Semua", so one custom type is enough to show the row.
  const variantFilter = useMemo(() => {
    if (view !== 'provider' || activeCategory === 'game') return { options: [], untyped: 0 };
    const operator = activeProvider ?? (
      activeCategory === 'ewallet' ? selectedEwallet : null
    );
    const scoped = products.filter((product) =>
      product.status === 'active' &&
      product.category === activeCategory &&
      (view !== 'provider' || !initialOperator ||
        isProductInProviderGroup(product, activeCategory, initialOperator)) &&
      (!operator || operator === 'All' ||
        sameProviderName(
          resolveProviderName(product.operator, product.providerAlias, product.storefrontGroup),
          operator,
        )),
    );
    const byKey = new Map<string, { label: string; count: number }>();
    let untyped = 0;
    for (const product of scoped) {
      const variant = resolveStoredVariant(product);
      if (!variant) {
        untyped += 1;
        continue;
      }
      const key = variant.toLowerCase();
      const entry = byKey.get(key);
      if (entry) entry.count += 1;
      else byKey.set(key, { label: variant, count: 1 });
    }
    const options = [...byKey.entries()]
      .map(([key, entry]) => ({ key, ...entry }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
    return { options, untyped };
  }, [
    products,
    activeCategory,
    activeProvider,
    selectedEwallet,
    view,
    initialOperator,
  ]);

  // A single type still needs the row when other products in the provider have
  // no type; otherwise "Semua" and that one pill would say the same thing.
  const showVariantPills = variantFilter.options.length > 1 ||
    (variantFilter.options.length === 1 && variantFilter.untyped > 0);
  const activeVariant = showVariantPills && variantFilter.options.some(({ label }) => label === selectedVariant)
    ? selectedVariant : 'Semua';

  // Scope for the game pills: active rows of this provider. The pill row itself is
  // built from these rows, so a group nobody sells no longer renders.
  const gameScopedProducts = useMemo(
    () => products.filter((product) =>
      product.status === 'active' &&
      product.category === activeCategory &&
      (view !== 'provider' || !initialOperator ||
        isProductInProviderGroup(product, activeCategory, initialOperator)) &&
      (selectedGame === 'All' ||
        sameProviderName(
          resolveProviderName(product.operator, product.providerAlias, product.storefrontGroup),
          selectedGame,
        )),
    ),
    [products, activeCategory, view, initialOperator, selectedGame],
  );
  const gameProductGroups = useMemo(
    () => buildGameProductGroups(gameScopedProducts),
    [gameScopedProducts],
  );
  // Switching provider can drop the group the buyer had selected. Deriving the
  // effective value instead of resetting state keeps the list from going empty
  // with no pill to explain why.
  const activeGameProductGroup = gameProductGroups.some(
    (group) => group.label === selectedGameProductGroup,
  )
    ? selectedGameProductGroup
    : 'Semua';
  // "Lainnya" is the fallback bucket, so a row of only Semua + Lainnya says
  // nothing; the row appears once a real group (Promo/Membership) exists.
  const hasNamedGameGroup = gameProductGroups.some(
    (group) => group.label !== 'Semua' && group.label !== 'Lainnya',
  );

  // Filtered Products
  const filteredProducts = useMemo(() => {
    const filtered = products.filter((p) => {
      if (p.category !== activeCategory && p.customCategorySlug !== activeCategory) return false;
      if (p.status !== 'active') return false;
      if (p.productKind === 'postpaid') return false;
      if (p.customCategoryId && p.customCategorySlug !== activeCategory) return false;
      if (!p.customCategoryId && p.category !== activeCategory) return false;
      if (
        view === 'provider' &&
        initialOperator &&
        !isProductInProviderGroup(p, activeCategory, initialOperator)
      ) {
        return false;
      }
      if (productSearch.trim()) {
        const query = productSearch.trim().toLocaleLowerCase('id-ID');
        if (!`${p.name} ${p.description} ${p.operator}`.toLocaleLowerCase('id-ID').includes(query)) {
          return false;
        }
      }

      if (activeCategory === 'pulsa' || activeCategory === 'data' || activeCategory === 'voucher') {
        const opToFilter = selectedOperator !== 'All' ? selectedOperator : detectedOperator;
        if (opToFilter && !sameProviderName(
          resolveProviderName(p.operator, p.providerAlias, p.storefrontGroup),
          opToFilter,
        )) {
          return false;
        }
      }

      if (activeCategory === 'ewallet') {
        if (selectedEwallet !== 'All' && !sameProviderName(
          resolveProviderName(p.operator, p.providerAlias, p.storefrontGroup),
          selectedEwallet,
        )) {
          return false;
        }
      }

      if (activeCategory === 'game') {
        if (selectedGame !== 'All' && !sameProviderName(
          resolveProviderName(p.operator, p.providerAlias, p.storefrontGroup),
          selectedGame,
        )) {
          return false;
        }
      }

      if (activeCategory === 'game' && view === 'provider' && activeGameProductGroup !== 'Semua') {
        if (getGameProductGroup(p) !== activeGameProductGroup) return false;
      }

      if (activeVariant !== 'Semua') {
        const variant = resolveStoredVariant(p) ?? '';
        if (variant.toLowerCase() !== activeVariant.toLowerCase()) return false;
      }

      return true;
    });
    const sorted = sortStorefrontProducts(filtered, role === 'agent');
    return activeCategory === 'data'
      ? groupAndSortDataProducts(sorted, role === 'agent').flatMap(({ products: groupProducts }) => groupProducts)
      : sorted;
  }, [
    products,
    role,
    activeCategory,
    detectedOperator,
    selectedOperator,
    selectedEwallet,
    selectedGame,
    productSearch,
    activeGameProductGroup,
    activeVariant,
    view,
    initialOperator,
  ]);

  const normalizedPhoneNumber = isPhoneDestinationCategory(activeCategory)
    ? normalizeMobileNumber(destinationNumber)
    : null;
  const isTargetReady = (() => {
    if (isPhoneDestinationCategory(activeCategory)) {
      return Boolean(normalizedPhoneNumber);
    }
    if (hasGenericDestination(activeCategory)) {
      return destinationNumber.trim().length >= 3 && destinationNumber.trim().length <= 128;
    }
    if (activeCategory === 'game') {
      return /^[a-zA-Z0-9._-]{4,64}$/.test(gameUserId.trim());
    }
    if (activeCategory === 'pln') {
      return plnValidatedNumber === plnMeterNumber.trim() && Boolean(plnValidatedNumber);
    }
    return false;
  })();

  const providerCards = useMemo(() => {
    const groups = new Map<string, { operator: string; product: CatalogProduct; count: number; vendors: string[] }>();
    const query = productSearch.trim().toLocaleLowerCase('id-ID');
    products
      .filter((product) =>
        product.status === 'active' &&
        (product.category === activeCategory || product.customCategorySlug === activeCategory) &&
        // Postpaid has its own provider step: the browse list must offer the
        // providers a bill can actually be checked against, and a prepaid
        // category must never offer a postpaid one.
        (isPostpaidView
          ? isPostpaidProduct(product)
          : !isPostpaidProduct(product)) &&
        (!query || `${product.name} ${product.operator} ${product.description}`
          .toLocaleLowerCase('id-ID')
          .includes(query)),
      )
      .forEach((product) => {
        // An admin alias merges two vendors selling the same brand into one card.
        const key = providerGroupKey(
          activeCategory,
          product.operator,
          product.providerAlias,
          product.storefrontGroup,
        );
        const existing = groups.get(key);
        if (existing) {
          existing.count += 1;
          if (!existing.vendors.includes(product.vendor)) existing.vendors.push(product.vendor);
          return;
        }
        groups.set(key, {
          operator: resolveProviderName(
            product.operator,
            product.providerAlias,
            product.storefrontGroup,
          ),
          product,
          count: 1,
          vendors: [product.vendor],
        });
      });
    return [...groups.values()].sort((a, b) => a.operator.localeCompare(b.operator, 'id'));
  }, [products, activeCategory, productSearch, isPostpaidView]);

  if (view === 'browse') {
    if (!showCategoryPicker && !promoOnly && ['pulsa', 'data'].includes(activeCategory)) {
      return (
        <Card className="overflow-hidden border-slate-200/80 shadow-sm">
          <CardContent className="min-h-32 p-4 sm:p-6">
            <p className="text-sm text-slate-600">
              Masukkan nomor tujuan untuk membuka pilihan produk.
            </p>
            <PhonePurchaseDrawer key={activeCategory} category={activeCategory} />
          </CardContent>
        </Card>
      );
    }

    return (
      <Card className="overflow-hidden border-slate-200/80 shadow-sm">
        {showCategoryPicker && (
        <div className="border-b border-slate-200 bg-slate-50 p-3 sm:p-4">
          <div className="grid grid-cols-4 gap-2 text-center sm:grid-cols-4 lg:grid-cols-8">
            {availableCategories.map((category) => {
              const Icon = categoryIcons[category] ?? LayoutGrid;
              const isActive = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => {
                    setActiveCategory(category);
                    setSelectedVariant('Semua');
                    onCategoryChange?.(category);
                  }}
                  aria-pressed={isActive}
                  className={`storefront-category-tile storefront-interactive flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-2 text-xs font-semibold transition-colors ${
                    isActive
                      ? `storefront-category-tile-active ${categoryStyles[category]?.active ?? "border-slate-200 bg-slate-100 text-slate-700"}`
                      : 'border-slate-200/70 bg-white/60 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span className={`storefront-category-icon flex h-8 w-8 items-center justify-center rounded-xl ${(categoryStyles[category]?.icon ?? "text-slate-600")}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="storefront-category-label">{categoryLabels[category] ?? dynamicCategoryLabel(category)}</span>
                </button>
              );
            })}

          </div>
        </div>
        )}

        <CardContent className="p-4 sm:p-6">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {showCategoryPicker
                  ? activeCategory === 'game'
                    ? 'Pilih Game'
                    : activeCategory === 'pulsa'
                      ? 'Pilih Operator'
                      : `Pilih ${(categoryLabels[activeCategory] ?? dynamicCategoryLabel(activeCategory))}`
                  : activeCategory === 'game' ? 'Pilih game' : 'Pilih provider'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Pilih layanan untuk melihat produk dan melanjutkan pesanan.
              </p>
            </div>
            <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 sm:inline-flex">
              {providerCards.length} layanan
            </span>
          </div>

          {catalogPending ? (
            <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, index) => (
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
          ) : providerCards.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-5 py-12 text-center">
              <HelpCircle className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm font-semibold text-slate-700">Layanan belum tersedia</p>
              <p className="mt-1 text-xs text-slate-500">
                Layanan aktif akan tampil di sini setelah disiapkan oleh admin.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-5">
              {providerCards.slice(0, showCategoryPicker ? 10 : undefined).map(({ operator, product, count }) => {
                const Icon = categoryIcons[activeCategory] ?? LayoutGrid;
                return (
                  <ProviderCard
                    key={`${activeCategory}:${operator}`}
                    name={operator}
                    count={count}
                    fromPrice={`Rp ${(role === 'agent'
                      ? product.sellPriceAgent ?? product.sellPriceUser
                      : product.sellPriceUser
                    ).toLocaleString('id-ID')}`}
                    imageUrl={product.providerIconUrl || null}
                    icon={<Icon className="h-7 w-7" aria-hidden="true" />}
                    portrait={activeCategory === 'game'}
                    onClick={() => {
                      const checkoutPath =
                        `/checkout/${encodeURIComponent(activeCategory)}/${encodeURIComponent(operator)}`;
                      const query = productSearch.trim();
                      router.push(query
                        ? `${checkoutPath}?search=${encodeURIComponent(query)}`
                        : checkoutPath);
                    }}
                  />
                );
              })}
              {showCategoryPicker && providerCards.length > 10 && (
                <Link
                  href="/produk"
                  className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white px-2 py-6 text-center text-xs font-semibold text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <LayoutGrid className="h-6 w-6 text-blue-600" aria-hidden="true" />
                  <span>Lihat semua</span>
                  <span className="text-[11px] font-normal text-slate-500">
                    {providerCards.length} layanan
                  </span>
                </Link>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-sm border-slate-200/80 overflow-hidden">
      {view !== 'provider' && !initialOperator && (
      <div className="grid grid-cols-4 gap-2 border-b border-slate-200 bg-slate-50 p-3 text-center sm:grid-cols-4 lg:grid-cols-8">
        {availableCategories.map((category) => {
          const Icon = categoryIcons[category] ?? LayoutGrid;
          const isActive = activeCategory === category;
          return (
            <button
              key={category}
              onClick={() => {
                setActiveCategory(category);
                setSelectedOperator('All');
                setSelectedVariant('Semua');
              }}
              className={`storefront-category-tile storefront-interactive flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-2 text-xs font-semibold transition-colors ${
                isActive
                  ? `storefront-category-tile-active ${categoryStyles[category]?.active ?? "border-slate-200 bg-slate-100 text-slate-700"}`
                  : 'border-slate-200/70 bg-white/60 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span className={`storefront-category-icon flex h-8 w-8 items-center justify-center rounded-xl ${(categoryStyles[category]?.icon ?? "text-slate-600")}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="storefront-category-label">{categoryLabels[category] ?? dynamicCategoryLabel(category)}</span>
            </button>
          );
        })}

      </div>
      )}

      <CardContent className="space-y-4 p-3 sm:p-6">
      {customCategories.find((item) => item.slug === activeCategory) && (
        <h2 className="text-sm font-bold text-slate-800">{customCategories.find((item) => item.slug === activeCategory)?.name}</h2>
      )}
        {/* CASE 1: PULSA / DATA / VOUCHER */}
        {!isPostpaidView && activeCategory !== 'ewallet' &&
          (isPhoneDestinationCategory(activeCategory) || hasGenericDestination(activeCategory)) && (
          <div className="space-y-3">
            <div>
                <Label htmlFor="telco-phone" className="text-xs uppercase text-slate-500 font-semibold mb-1 block">
                {hasGenericDestination(activeCategory)
                  ? 'Nomor Tujuan'
                  : `Nomor Handphone Tujuan ${activeCategory === 'voucher' ? '(Untuk Notifikasi SN Voucher)' : ''}`}
              </Label>
              <div className="relative">
                <Input
                  id="telco-phone"
                  type={hasGenericDestination(activeCategory) ? 'text' : 'tel'}
                  maxLength={hasGenericDestination(activeCategory) ? 128 : 32}
                  placeholder={hasGenericDestination(activeCategory) ? 'Masukkan ID / nomor tujuan' : 'Contoh: 081234567890'}
                  value={destinationNumber}
                  onChange={(e) => {
                    updateDestination(e.target.value);
                  }}
                  className={`text-base font-medium tracking-wide h-11 ${isPhoneDestinationCategory(activeCategory) ? 'pr-32' : ''}`}
                />
                {!promoOnly && isPhoneDestinationCategory(activeCategory) && detectedOperator && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{detectedOperator}</span>
                  </div>
                )}
              </div>
              {operatorMismatch && (
                <div
                  role="alert"
                  className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                >
                  <span className="min-w-0 flex-1">
                    Nomor ini terdeteksi <strong>{operatorMismatch.detected}</strong>, bukan{' '}
                    {operatorMismatch.selected}. Produk {operatorMismatch.selected} bisa gagal.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (view === 'provider') {
                        try {
                          sessionStorage.setItem(PHONE_PURCHASE_KEY, JSON.stringify({
                            number: normalizedPhoneNumber, category: activeCategory,
                            provider: operatorMismatch.detected, createdAt: Date.now(),
                          }));
                        } catch {
                          // The destination can still be entered on the provider page.
                        }
                        router.push(
                          `/checkout/${encodeURIComponent(activeCategory)}/${encodeURIComponent(operatorMismatch.detected)}`,
                        );
                        return;
                      }
                      setSelectedOperator(operatorMismatch.detected);
                      setSelectedVariant('Semua');
                    }}
                    className="shrink-0 rounded-md bg-amber-900 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-amber-800"
                  >
                    Ganti ke {operatorMismatch.detected}
                  </button>
                </div>
              )}
            </div>

            {/* Operator Filter Pills */}
            {view !== 'provider' && availableOperators.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {['All', ...availableOperators].map((op) => (
                  <button
                    key={op}
                    onClick={() => {
                      setSelectedOperator(op);
                      setSelectedVariant('Semua');
                    }}
                    aria-pressed={
                      op === 'All'
                        ? selectedOperator === 'All' && !detectedOperator
                        : (selectedOperator !== 'All' ? selectedOperator : detectedOperator) === op
                    }
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      (op === 'All'
                        ? selectedOperator === 'All' && !detectedOperator
                        : (selectedOperator !== 'All' ? selectedOperator : detectedOperator) === op)
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {op === 'All' ? 'Semua Operator' : (
                      <span className="inline-flex items-center gap-1.5">
                        {(() => {
                          const providerProduct = products.find((product) =>
                            product.status === 'active' &&
                                                      (product.category === activeCategory || product.customCategorySlug === activeCategory) &&
                            sameProviderName(
                              resolveProviderName(product.operator, product.providerAlias, product.storefrontGroup),
                              op,
                            ) &&
                            product.providerIconUrl,
                          );
                          return providerProduct?.providerIconUrl ? (
                            <span
                              aria-hidden="true"
                              className="h-4 w-4 rounded-full bg-contain bg-center bg-no-repeat"
                              style={{ backgroundImage: `url("${providerProduct.providerIconUrl}")` }}
                            />
                          ) : null;
                        })()}
                        {op}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* CASE 2: TOPUP E-WALLET */}
        {activeCategory === 'ewallet' && (
          <div className="space-y-3">
            <div>
              <Label className="text-xs uppercase text-slate-500 font-semibold mb-1.5 block">
                Pilih E-Wallet
              </Label>
              {view !== 'provider' && availableEwallets.length > 0 && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {['All', ...availableEwallets].map((ew) => (
                  <button
                    key={ew}
                    onClick={() => setSelectedEwallet(ew)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all text-center ${
                      selectedEwallet === ew
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-800 shadow-sm'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {ew === 'All' ? 'Semua E-Wallet' : ew}
                  </button>
                ))}
              </div>}
            </div>

            <div>
              <Label htmlFor="ewallet-phone" className="text-xs uppercase text-slate-500 font-semibold mb-1 block">
                Nomor HP Akun {selectedEwallet === 'All' ? 'E-Wallet' : selectedEwallet}
              </Label>
              <Input
                id="ewallet-phone"
                type="tel"
                placeholder="081234567890"
                value={destinationNumber}
                onChange={(e) => updateDestination(e.target.value)}
                className="h-11"
              />
            </div>
          </div>
        )}

        {/* CASE 3: TOPUP GAME */}
        {activeCategory === 'game' && (
          <div className="space-y-3">
            {view !== 'provider' && <div>
              <Label className="text-xs uppercase text-slate-500 font-semibold mb-1.5 block">
                Pilih Game Favorit
              </Label>
              {view !== 'provider' && availableGames.length > 0 && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {['All', ...availableGames].map((game) => (
                  <button
                    key={game}
                    onClick={() => setSelectedGame(game)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all text-center ${
                      selectedGame === game
                        ? 'bg-blue-50 border-blue-600 text-blue-900 shadow-sm'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {game === 'All' ? 'Semua Game' : game}
                  </button>
                ))}
              </div>}
            </div>}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2">
                <Label htmlFor="game-userid" className="text-xs mb-1 block">
                User ID / Player ID ({selectedGame === 'All' ? 'Game' : selectedGame}) *
                </Label>
                <Input
                  id="game-userid"
                  placeholder="Contoh: 184920194"
                  value={gameUserId}
                  autoComplete="off"
                  maxLength={64}
                  onChange={(e) => {
                    setGameUserId(e.target.value);
                    setGameInputError('');
                  }}
                  className="h-10"
                />
              </div>

              {(gameRequiresServerZone(selectedGame) ||
                (selectedGame === 'All' && availableGames.some(gameRequiresServerZone))) && (
                <div>
                  <Label htmlFor="game-zoneid" className="text-xs mb-1 block">
                    Zone / Server ID{gameRequiresServerZone(selectedGame) ? ' *' : ''}
                  </Label>
                  <Input
                    id="game-zoneid"
                    placeholder="Contoh: 2091"
                    value={gameZoneId}
                    inputMode="numeric"
                    maxLength={10}
                    onChange={(e) => {
                      setGameZoneId(e.target.value);
                      setGameInputError('');
                    }}
                    className="h-10"
                  />
                </div>
              )}
            </div>
            {gameInputError && (
              <p role="alert" className="text-xs text-rose-700">{gameInputError}</p>
            )}
            {gameRequiresServerZone(selectedGame) && (
              <p className="text-xs text-slate-500">
                Mobile Legends memerlukan User ID dan Zone ID. Pastikan keduanya sesuai akun game.
              </p>
            )}
            {gameUserId && !/^[a-zA-Z0-9._-]{4,64}$/.test(gameUserId.trim()) && (
              <p role="alert" className="text-xs text-rose-700">
                User ID harus berisi 4–64 karakter berupa huruf, angka, titik, garis bawah, atau tanda hubung.
              </p>
            )}
            {gameRequiresServerZone(selectedGame) && gameZoneId &&
              !/^\d{1,10}$/.test(gameZoneId.trim()) && (
                <p role="alert" className="text-xs text-rose-700">
                  Zone / Server ID harus berisi angka.
                </p>
              )}
          </div>
        )}

        {/* CASE 4: TOKEN PLN */}
        {activeCategory === 'pln' && (
          <div className="space-y-3">
            <div>
              <Label htmlFor="pln-id" className="text-xs uppercase text-slate-500 font-semibold mb-1 block">
                Nomor Meter / ID Pelanggan PLN
              </Label>
              <div className="flex gap-2">
                <Input
                  id="pln-id"
                  placeholder="Contoh: 14283948172"
                  value={plnMeterNumber}
                  onChange={(e) => {
                    setPlnMeterNumber(e.target.value);
                    setPlnValidatedNumber('');
                    setPlnValidationError('');
                  }}
                  inputMode="numeric"
                  maxLength={16}
                  className="h-11"
                />
              </div>
            </div>

            {plnValidationError && (
              <p role="alert" className="text-xs text-rose-700">{plnValidationError}</p>
            )}
          </div>
        )}

        {/* CASE 5: TAGIHAN — the bill-type pills only; the regular products are
            listed below, the postpaid quote sits under the whole grid. */}

        {/* DENOMINATION SELECTION GRID. A postpaid-only category has no
            denomination to pick: the bill quote below is the whole flow. */}
        {!(isPostpaidView && filteredProducts.length + regularBillProducts.length === 0) && (
        <div className="pt-4 border-t border-slate-100">
          {view === 'provider' && activeCategory === 'game' && hasNamedGameGroup && (
            <ProductTypeFilters
              key={`game:${initialOperator}`}
              options={gameProductGroups}
              selected={activeGameProductGroup}
              onSelect={setSelectedGameProductGroup}
            />
          )}
          {view === 'provider' && showVariantPills && (
            <ProductTypeFilters
              key={`${activeCategory}:${initialOperator}`}
              options={[
                { label: 'Semua', count: variantFilter.options.reduce((sum, option) => sum + option.count, variantFilter.untyped) },
                ...variantFilter.options,
              ]}
              selected={activeVariant}
              onSelect={setSelectedVariant}
            />
          )}
          {view === 'provider' && (
            <div className="relative mb-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={productSearch}
                onChange={(event) => setProductSearch(event.target.value)}
                placeholder="Cari produk..."
                aria-label="Cari produk"
                className="h-10 rounded-xl pl-9"
              />
            </div>
          )}
          <div className="flex justify-between items-center mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {`Pilih nominal & produk (${filteredProducts.length + (isPostpaidView ? regularBillProducts.length : 0)})`}
            </span>
            {role === 'agent' && (
              <Badge variant="success" className="text-[10px]">
                Harga Member Aktif
              </Badge>
            )}
          </div>

          {catalogPending ? (
            <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="flex min-h-28 flex-col justify-between rounded-xl border border-slate-200 bg-white/60 p-3">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-9 w-9 rounded-lg" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                  <Skeleton className="mt-3 h-4 w-2/3" />
                </div>
              ))}
            </div>
          ) : filteredProducts.length + (isPostpaidView ? regularBillProducts.length : 0) === 0 ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200">
              <HelpCircle className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-700">
                {products.some((product) => product.status === 'active' && (product.category === activeCategory || product.customCategorySlug === activeCategory) && product.productKind !== 'postpaid')
                  ? 'Tidak ada produk ditemukan'
                  : 'Produk belum tersedia'}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {products.some((product) => product.status === 'active' && (product.category === activeCategory || product.customCategorySlug === activeCategory) && product.productKind !== 'postpaid')
                  ? 'Periksa nomor atau pilih provider lain.'
                  : 'Produk aktif untuk kategori ini akan tampil setelah dikelola di dashboard.'}
              </p>
            </div>
          ) : (
            <>
            {(activeCategory === 'data'
              ? groupAndSortDataProducts(filteredProducts, role === 'agent')
              : [{ group: '', products: [...filteredProducts, ...(isPostpaidView ? regularBillProducts : []).filter((product) =>
                  !filteredProducts.some((item) => item.id === product.id))] }]
            ).map(({ group, products: groupProducts }) => (
              <section key={group} aria-label={group ? `Paket ${group.toLocaleLowerCase('id-ID')}` : undefined} className="mb-4 last:mb-0">
                {group && <h3 className="mb-2 border-b border-slate-200 pb-2 text-xs font-bold uppercase tracking-wider text-slate-500">{group}</h3>}
                <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
                  {groupProducts.map((product) => {
                const { duration, quota } = parseDataProduct(product);
                const userPrice = product.sellPriceUser;
                const memberPrice = product.sellPriceAgent ?? userPrice;
                const activePrice = role === 'agent' ? memberPrice : userPrice;
                const discount = discountPercent(activePrice, product.compareAtPrice);
                const Icon = categoryIcons[product.category] ?? LayoutGrid;
                const requiresZone = product.category === 'game' &&
                  gameRequiresServerZone(product.operator);
                const validGameInput = /^[a-zA-Z0-9._-]{4,64}$/.test(gameUserId.trim()) &&
                  (!requiresZone || /^\d{1,10}$/.test(gameZoneId.trim()));
                const isSelected = selectedProductId === product.id;

                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={!isTargetReady || (product.category === 'game' && !validGameInput)}
                    aria-label={`Pilih ${product.name}${
                      product.promoBadge?.trim() ? `, badge ${product.promoBadge.trim()}` : ''
                    }${discount ? `, diskon ${discount} persen` : ''}, ${activePrice.toLocaleString('id-ID')} rupiah`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      let dest = destinationNumber;
                      let cust: string | undefined;
                      let zone: string | undefined;

                      if (activeCategory === 'pln') {
                        dest = plnMeterNumber;
                      } else if (activeCategory === 'tagihan') {
                        return;
                      } else if (activeCategory === 'game') {
                        if (
                          gameRequiresServerZone(product.operator) &&
                          !/^\d{1,10}$/.test(gameZoneId.trim())
                        ) {
                          setGameInputError('Mobile Legends memerlukan Zone / Server ID numerik.');
                          return;
                        }
                        if (!/^[a-zA-Z0-9._-]{4,64}$/.test(gameUserId.trim())) {
                          setGameInputError('Masukkan User ID game yang valid (4–64 karakter).');
                          return;
                        }
                        dest = gameUserId;
                        zone = gameZoneId.trim() || undefined;
                      }

                      onSelectProduct?.(
                        { ...product, sellPriceAgent: memberPrice },
                        normalizeOrderDestination(product.category, dest),
                        cust,
                        zone,
                      );
                    }}
                    className={`storefront-interactive liquid-product-card group relative flex min-h-28 min-w-0 flex-col justify-between rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-55 sm:p-3.5 ${
                      isSelected
                        ? 'product-card-selected border-sky-500 bg-sky-50/80 ring-2 ring-sky-500/20 shadow-[0_8px_24px_rgba(14,165,233,0.14)]'
                        : 'border-slate-200 bg-white/60 hover:border-blue-300 hover:shadow-sm'
                    }`}
                  >
                    {isSelected && (
                      <span className="product-card-selected-badge absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-sky-600 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white shadow-sm">
                        <span aria-hidden="true" className="product-card-selected-check flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white text-sky-700">
                          ✓
                        </span>
                        Dipilih
                      </span>
                    )}
                    {isSelected && (
                      <span className="sr-only">Produk terpilih</span>
                    )}
                    {activeCategory === 'data' && (
                      <p className="mb-1 text-[10px] font-semibold text-slate-500">
                        {duration ? `${duration} hari` : 'Masa aktif tidak diketahui'}{quota ? ` / ${quota} GB` : ''}
                      </p>
                    )}
                    {(discount || product.promoBadge?.trim()) && (
                      <div className="mb-2 flex min-w-0 items-start justify-between gap-1.5">
                        {product.promoBadge?.trim() ? (
                          <span className="inline-flex min-w-0 truncate rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-800">
                            {product.promoBadge.trim()}
                          </span>
                        ) : <span />}
                        {discount && (
                          <span className="shrink-0 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white shadow-sm">
                            -{discount}%
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg text-slate-500">
                        {product.providerIconUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={product.providerIconUrl}
                            alt=""
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        )}
                      </span>
                      <h4
                        className="min-w-0 break-words text-xs font-medium leading-snug text-slate-900 transition-colors group-hover:text-blue-600 sm:text-sm"
                        title={product.name}
                      >
                        {product.name}
                      </h4>
                    </div>
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5">
                      {product.compareAtPrice && product.compareAtPrice > activePrice && (
                        <span className="text-[10px] text-slate-400 line-through">
                          Rp {product.compareAtPrice.toLocaleString('id-ID')}
                        </span>
                      )}
                      <span className="font-sans text-sm font-bold text-slate-900 sm:text-base">
                        Rp {activePrice.toLocaleString('id-ID')}
                      </span>
                      {/* Two vendors can sell the same nominal, so a labelled
                          product shows its source; unlabelled ones stay clean. */}
                      {vendorBadgeOf(product) && (
                        <span className="ml-auto inline-flex shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                          {vendorBadgeOf(product)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
              </section>
            ))}
            </>
          )}
        </div>
        )}

        {/* The postpaid quote sits below the product grid so the prepaid
            denominations stay first, as the storefront expects. */}
        {isPostpaidView && (
          <section className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/50 p-3">
            <h3 className="text-sm font-semibold text-slate-800">{billProducts.length === 1 ? 'Cek tagihan' : 'Pilih produk pascabayar'}</h3>
            {billProducts.length === 0 ? (
              <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">Belum ada produk pascabayar aktif. Aktifkan produk di dashboard lalu muat ulang halaman.</p>
            ) : billProducts.length === 1 ? (
              <article className="rounded-xl border border-slate-200 bg-white p-4">
                <h4 className="font-semibold text-slate-900">{billProducts[0].name}</h4>
                {billProducts[0].description.trim() && (
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{billProducts[0].description}</p>
                )}
                <BillInquiryFlow
                  products={billProducts}
                  selectedProductId={billProducts[0].id}
                  onRequireAuth={() => onRequireAuth?.()}
                />
              </article>
            ) : (
              <BillInquiryFlow
                products={billProducts}
                onRequireAuth={() => onRequireAuth?.()}
              />
            )}
          </section>
        )}
      </CardContent>
    </Card>
  );
}


