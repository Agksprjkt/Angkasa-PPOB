import { useState } from 'react';
import Link from 'next/link';
import { LayoutGrid } from 'lucide-react';
import { usePPOB } from '@/context/PPOBContext';
import { Card } from '@/components/ui/card';
import {
  activeProductCategories,
  prioritizeHomeCategories,
  PRODUCT_CATEGORY_GROUPS,
  PRODUCT_CATEGORY_ORDER,
  productCategoryItem,
} from '@/lib/product-categories';
import { isPostpaidCategory, isPostpaidProduct, postpaidCategoriesOf } from '@/lib/product-kind';
import { providerGroupKey, resolveProviderName } from '@/lib/provider-alias';

interface ProductCategoryGridProps {
  variant?: 'home' | 'index';
}

function TileRow({ categories, origin }: { categories: string[]; origin: 'home' | 'all' }) {
  return (
    <div>
      <div className="grid grid-cols-4 gap-1.5 sm:gap-3 lg:hidden">
        {categories.slice(0, 7).map((category) => (
          <CategoryTile key={category} category={category} origin={origin} />
        ))}
        {categories.length > 7 && <MoreTile />}
      </div>
      <div className="hidden grid-cols-6 gap-4 lg:grid">
        {categories.slice(0, categories.length > 12 ? 11 : 12).map((category) => (
          <CategoryTile key={category} category={category} origin={origin} />
        ))}
        {categories.length > 12 && <MoreTile />}
      </div>
    </div>
  );
}

function MoreTile() {
  return (
    <Link
      href="/produk"
      className="storefront-category-tile storefront-interactive group flex min-h-[84px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2 text-center transition hover:-translate-y-0.5 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:min-h-[92px] sm:gap-2 sm:px-2 sm:py-3 lg:min-h-[84px] lg:flex-row lg:justify-start lg:gap-3 lg:border lg:border-slate-200 lg:bg-slate-50/60 lg:px-4 lg:py-3 lg:text-left lg:shadow-sm"
    >
      <span className="storefront-category-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-sky-700 transition-colors group-hover:bg-sky-200 sm:h-12 sm:w-12 lg:h-11 lg:w-11">
        <LayoutGrid className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="storefront-category-label max-w-full break-words text-xs font-medium leading-tight text-slate-800 sm:text-sm lg:mt-0 lg:text-sm lg:font-semibold">
        Lainnya
      </span>
    </Link>
  );
}

function CategoryTile({
  category,
  origin,
}: {
  category: string;
  origin: 'home' | 'all';
}) {
  const { label, icon: Icon } = productCategoryItem(category);

  return (
    <Link
      href={`/produk/${encodeURIComponent(category)}?from=${origin}`}
      className="storefront-category-tile storefront-interactive group flex min-h-[84px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2 text-center transition hover:-translate-y-0.5 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:min-h-[92px] sm:gap-2 sm:px-2 sm:py-3 lg:min-h-[84px] lg:flex-row lg:justify-start lg:gap-3 lg:border lg:border-slate-200 lg:bg-slate-50/60 lg:px-4 lg:py-3 lg:text-left lg:shadow-sm"
    >
      <span className="storefront-category-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-sky-700 transition-colors group-hover:bg-sky-200 sm:h-12 sm:w-12 lg:h-11 lg:w-11">
        <Icon className="h-5 w-5 text-sky-700" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="storefront-category-label max-w-full break-words text-xs font-medium leading-tight text-slate-800 sm:text-sm lg:mt-0 lg:text-sm lg:font-semibold">
        {label}
      </span>
    </Link>
  );
}

export default function ProductCategoryGrid({
  variant = 'index',
}: ProductCategoryGridProps) {
  const { products } = usePPOB();
  const [homeProductType, setHomeProductType] = useState<'prepaid' | 'postpaid'>('prepaid');
  const categories = [...new Set([
    ...PRODUCT_CATEGORY_ORDER,
    ...activeProductCategories(products),
  ])];
  // Postpaid is its own shelf: a bill check is not a top-up, and sharing one
  // grid made the prepaid tiles count products that category cannot sell there.
  const postpaidCategories = postpaidCategoriesOf(products);
  const prepaid = categories.filter((category) => !isPostpaidCategory(category, postpaidCategories));
  const postpaidGroups = new Map<string, typeof products>();
  for (const product of products) {
    if (product.status !== 'active' || !isPostpaidProduct(product)) continue;
    const key = providerGroupKey(product.customCategorySlug || product.category, product.operator, product.providerAlias, product.storefrontGroup);
    const group = postpaidGroups.get(key) ?? [];
    group.push(product);
    postpaidGroups.set(key, group);
  }
  const postpaidProducts = [...postpaidGroups.entries()];
  const postpaidCards = postpaidProducts.map(([key, group]) => {
    const product = group[0];
    const category = product.customCategorySlug || product.category;
    const providerName = resolveProviderName(product.operator, product.providerAlias, product.storefrontGroup);
    const { icon: Icon } = productCategoryItem(category);
    const name = product.customCategoryName ? `${product.customCategoryName} · ${providerName}` : providerName;
    const imageUrl = group.find((item) => item.providerIconUrl)?.providerIconUrl;
    return (
      <Link
        key={key}
        href={`/checkout/${encodeURIComponent(category)}/${encodeURIComponent(providerName)}?from=${variant === 'home' ? 'home' : 'all'}`}
        className="storefront-category-tile storefront-interactive group flex min-h-[108px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white p-2 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-sky-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 lg:min-h-[84px] lg:flex-row lg:justify-start lg:gap-3 lg:p-3 lg:text-left"
      >
        <span className="storefront-category-icon flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-sky-100 text-sky-700 lg:h-11 lg:w-11">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <Icon className="h-5 w-5" aria-hidden="true" />
          )}
        </span>
          <span className="w-full min-w-0 max-w-full flex-1 lg:w-auto lg:max-w-none">
            <span className="storefront-category-label block line-clamp-2 text-[11px] font-semibold leading-tight text-slate-900 sm:text-xs lg:text-sm">
            {name}
          </span>
            <span className="storefront-category-meta mt-1 block text-[10px] leading-tight text-slate-500 sm:text-[11px]">
            {group.length} produk
          </span>
        </span>
      </Link>
    );
  });
  const homeCategories = prioritizeHomeCategories(prepaid);
  if (variant === 'home') {
    const showPostpaid = homeProductType === 'postpaid';
    return (
      <section id="product-catalog" className="space-y-3" aria-label="Katalog produk">
        <div className="home-product-switcher" role="group" aria-label="Jenis produk">
          <button
            type="button"
            aria-pressed={!showPostpaid}
            onClick={() => setHomeProductType('prepaid')}
            className={`home-product-switcher-button ${!showPostpaid ? 'is-active' : ''}`}
          >
            Prabayar
          </button>
          <button
            type="button"
            aria-pressed={showPostpaid}
            onClick={() => setHomeProductType('postpaid')}
            className={`home-product-switcher-button ${showPostpaid ? 'is-active' : ''}`}
          >
            Pascabayar
          </button>
        </div>
        <Card className="rounded-2xl p-3 sm:p-4">
          {showPostpaid ? (
            <div className="space-y-3" aria-labelledby="postpaid-products-heading">
              <h2 id="postpaid-products-heading" className="sr-only">Pascabayar</h2>
              {postpaidProducts.length > 0 ? (
                <div className="grid grid-cols-4 gap-1.5 sm:gap-3 lg:grid-cols-6 lg:gap-4">{postpaidCards}</div>
              ) : (
                <p className="py-5 text-center text-sm text-slate-500">Produk pascabayar belum tersedia.</p>
              )}
            </div>
          ) : (
            <div aria-labelledby="product-categories-heading">
              <h2 id="product-categories-heading" className="sr-only">Prabayar</h2>
              <TileRow categories={homeCategories} origin="home" />
            </div>
          )}
        </Card>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      {PRODUCT_CATEGORY_GROUPS.map(({ id, label, categories: grouped }) => {
        const visible = grouped.filter((category) => prepaid.includes(category));
        return visible.length ? (
          <section key={id} aria-labelledby={`category-group-${id}`} className="space-y-3">
            <h2 id={`category-group-${id}`} className="border-b border-slate-200 pb-2 text-sm font-bold text-slate-800">{label}</h2>
            <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-6">
              {visible.map((category) => <CategoryTile key={category} category={category} origin="all" />)}
            </div>
          </section>
        ) : null;
      })}
      {prepaid.filter((category) => !PRODUCT_CATEGORY_ORDER.includes(category as never)).length > 0 && (
        <section aria-labelledby="category-group-other" className="space-y-3">
          <h2 id="category-group-other" className="border-b border-slate-200 pb-2 text-sm font-bold text-slate-800">Kategori lainnya</h2>
          <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-6">
            {prepaid.filter((category) => !PRODUCT_CATEGORY_ORDER.includes(category as never)).map((category) => (
              <CategoryTile key={category} category={category} origin="all" />
            ))}
          </div>
        </section>
      )}
      {postpaidProducts.length > 0 && (
        <section aria-labelledby="category-group-postpaid" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
          <h2 id="category-group-postpaid" className="text-sm font-bold text-slate-800">Pascabayar</h2>
          <div className="grid grid-cols-4 gap-1.5 sm:gap-3 lg:grid-cols-6 lg:gap-4">
            {postpaidCards}
          </div>
        </section>
      )}
    </div>
  );
}
