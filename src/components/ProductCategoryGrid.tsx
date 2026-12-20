import Link from 'next/link';
import { LayoutGrid } from 'lucide-react';
import { usePPOB } from '@/context/PPOBContext';
import { Card } from '@/components/ui/card';
import {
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
    <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-8">
      {categories.map((category) => (
        <CategoryTile key={category} category={category} origin={origin} />
      ))}
    </div>
  );
}

function CategoryTile({
  category,
  origin,
}: {
  category: string;
  origin: 'home' | 'all';
}) {
  const { label, icon: Icon, iconClass, tileClass } = productCategoryItem(category);

  return (
    <Link
      href={`/produk/${encodeURIComponent(category)}?from=${origin}`}
      className="storefront-interactive flex min-h-[92px] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-2 py-3 text-center transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      <span className={`flex h-11 w-11 items-center justify-center rounded-full ${tileClass} ${iconClass}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="max-w-full break-words text-xs font-semibold leading-tight text-slate-700 sm:text-sm">
        {label}
      </span>
    </Link>
  );
}

export default function ProductCategoryGrid({
  variant = 'index',
}: ProductCategoryGridProps) {
  const { products } = usePPOB();
  const categories = [...new Set([
    ...PRODUCT_CATEGORY_ORDER,
    ...products.filter((product) => !product.customCategoryId).map((product) => product.category),
    ...products.map((product) => product.customCategorySlug).filter((slug): slug is string => Boolean(slug)),
  ])];
  // Postpaid is its own shelf: a bill check is not a top-up, and sharing one
  // grid made the prepaid tiles count products that category cannot sell there.
  const postpaidCategories = postpaidCategoriesOf(products);
  const prepaid = categories.filter((category) => !isPostpaidCategory(category, postpaidCategories));
  const postpaidProducts = [...new Map(
    products
      .filter((product) => product.status === 'active' && isPostpaidProduct(product))
      .map((product) => {
        const providerName = resolveProviderName(product.operator, product.providerAlias, product.storefrontGroup);
        return [providerGroupKey(product.customCategorySlug || product.category, product.operator, product.providerAlias, product.storefrontGroup), {
          category: product.customCategorySlug || product.category,
          providerName,
          label: product.customCategoryName ? `${product.customCategoryName} · ${providerName}` : providerName,
        }];
      }),
  ).values()];
  if (variant === 'home') {
    return (
      <section id="product-catalog" className="space-y-3" aria-labelledby="product-categories-heading">
        <Card className="space-y-3 rounded-2xl p-3 sm:p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="product-categories-heading" className="text-base font-bold text-slate-900">
              Pilih kategori
            </h2>
            <Link
              href="/produk"
              className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
            >
              Semua produk
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <TileRow categories={prepaid} origin="home" />
        </Card>
        {postpaidProducts.length > 0 && (
          <Card className="space-y-3 rounded-2xl p-3 sm:p-4">
            <div className="space-y-0.5">
              <h2 className="text-base font-bold text-slate-900">Pascabayar</h2>
              <p className="text-xs text-slate-500">Pilih produk untuk cek tagihan.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {postpaidProducts.map((product) => (
                <Link
                  key={providerGroupKey(product.category, product.providerName)}
                  href={`/produk/${encodeURIComponent(product.category)}?provider=${encodeURIComponent(product.providerName)}&from=home`}
                  className="storefront-interactive flex min-h-20 items-center rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {product.label}
                </Link>
              ))}
            </div>
          </Card>
        )}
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
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {postpaidProducts.map((product) => (
              <Link
                key={providerGroupKey(product.category, product.providerName)}
                href={`/produk/${encodeURIComponent(product.category)}?provider=${encodeURIComponent(product.providerName)}&from=all`}
                className="storefront-interactive flex min-h-20 items-center rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {product.label}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
