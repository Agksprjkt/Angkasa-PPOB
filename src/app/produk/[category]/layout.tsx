import type { Metadata } from 'next';
import { eq } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { customProductCategories, products } from '@/lib/server/db/schema';
import { PRODUCT_CATEGORY_ORDER, decodeRouteCategory, productCategoryItem } from '@/lib/product-categories';
import type { ProductCategory } from '@/types/ppob';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category: rawCategory } = await params;
  const category = decodeRouteCategory(rawCategory);
  const builtIn = PRODUCT_CATEGORY_ORDER.includes(category as ProductCategory);
  const custom = builtIn
    ? undefined
    : (await getDatabase().select().from(customProductCategories).where(eq(customProductCategories.slug, category)).limit(1))[0];
  // Vendor-fed categories (e.g. "Paket SMS & Telpon") exist only as a value on
  // products, so the route must accept them the same way the page does.
  const known = builtIn || Boolean(custom) || (await getDatabase()
    .select({ category: products.category })
    .from(products)
    .where(eq(products.category, category))
    .limit(1)).length > 0;
  if (!known) {
    return {
      title: 'Kategori tidak ditemukan',
      alternates: { canonical: '/produk' },
    };
  }

  const label = custom?.name ?? productCategoryItem(category as ProductCategory).label;
  return {
    title: label,
    description: `Pilih provider ${label} untuk melihat produk yang tersedia.`,
    alternates: { canonical: `/produk/${encodeURIComponent(category)}` },
  };
}

export default function ProductCategoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
