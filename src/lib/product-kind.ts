import type { ProductKind } from '@/types/ppob';

export function isPostpaidProduct(product: { productKind?: ProductKind | null }) {
  return product.productKind === 'postpaid';
}

// A category is postpaid when it is the built-in Tagihan, or a custom category
// whose active products are postpaid. Listrik/PLN belongs here too: a postpaid
// bill is still a bill even when the vendor files it under `pln`.
export function postpaidCategoriesOf(products: {
  status?: string | null;
  category?: string | null;
  customCategorySlug?: string | null;
  productKind?: ProductKind | null;
}[]) {
  const slugs = new Set<string>();
  for (const product of products) {
    if (product.status !== 'active' || !isPostpaidProduct(product)) continue;
    const slug = product.customCategorySlug?.trim() || product.category?.trim() || '';
    if (slug) slugs.add(slug);
  }
  return slugs;
}

// Prabayar is everything else, so a postpaid bill never lands in the paid-up
// category cards.
export function isPostpaidCategory(category: string, postpaidCategories: Set<string>) {
  return category === 'tagihan' || postpaidCategories.has(category);
}
