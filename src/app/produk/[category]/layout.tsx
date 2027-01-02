import type { Metadata } from 'next';
import { decodeRouteCategory } from '@/lib/product-categories';
import { requireCategoryLabel } from '@/lib/server/route-category';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category: rawCategory } = await params;
  const category = decodeRouteCategory(rawCategory);
  const label = await requireCategoryLabel(category);
  return {
    title: label,
    description: `Pilih provider ${label} untuk melihat produk yang tersedia.`,
    alternates: { canonical: `/produk/${encodeURIComponent(category)}` },
  };
}

export default async function ProductCategoryLayout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ category: string }>;
}) {
  await requireCategoryLabel(decodeRouteCategory((await params).category));
  return children;
}
