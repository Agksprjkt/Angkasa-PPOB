import type { Metadata } from 'next';
import { eq } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { customProductCategories } from '@/lib/server/db/schema';
import { PRODUCT_CATEGORY_ORDER, productCategoryItem } from '@/lib/product-categories';
import type { ProductCategory } from '@/types/ppob';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const custom = PRODUCT_CATEGORY_ORDER.includes(category as ProductCategory)
    ? null
    : (await getDatabase().select().from(customProductCategories).where(eq(customProductCategories.slug, category)).limit(1))[0];
  if (!PRODUCT_CATEGORY_ORDER.includes(category as ProductCategory) && !custom) {
    return {
      title: 'Kategori tidak ditemukan',
      alternates: { canonical: '/produk' },
    };
  }

  const label = custom?.name ?? productCategoryItem(category as ProductCategory).label;
  return {
    title: label,
    description: `Pilih provider ${label} untuk melihat produk yang tersedia.`,
    alternates: { canonical: `/produk/${category}` },
  };
}

export default function ProductCategoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
