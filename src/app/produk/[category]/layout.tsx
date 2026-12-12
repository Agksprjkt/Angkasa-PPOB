import type { Metadata } from 'next';
import { PRODUCT_CATEGORY_ITEMS, PRODUCT_CATEGORY_ORDER } from '@/lib/product-categories';
import type { ProductCategory } from '@/types/ppob';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  if (!PRODUCT_CATEGORY_ORDER.includes(category as ProductCategory)) {
    return {
      title: 'Kategori tidak ditemukan',
      alternates: { canonical: '/produk' },
    };
  }

  const label = PRODUCT_CATEGORY_ITEMS[category as ProductCategory].label;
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
