import type { ProductKind } from '@/types/ppob';

export function isPostpaidProduct(product: { productKind?: ProductKind | null }) {
  return product.productKind === 'postpaid';
}
