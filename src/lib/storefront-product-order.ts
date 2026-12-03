type StorefrontPrice = {
  name: string;
  sellPriceUser: number;
  sellPriceAgent?: number | null;
  compareAtPrice?: number | null;
};

export function sortStorefrontProducts<T extends StorefrontPrice>(
  products: readonly T[],
  isAgent: boolean,
): T[] {
  return products
    .map((product, index) => {
      const price = isAgent
        ? product.sellPriceAgent ?? product.sellPriceUser
        : product.sellPriceUser;
      return {
        product,
        index,
        price,
        discounted: (product.compareAtPrice ?? 0) > price,
      };
    })
    .sort((a, b) =>
      Number(b.discounted) - Number(a.discounted) ||
      a.price - b.price ||
      a.product.name.localeCompare(b.product.name, 'id') ||
      a.index - b.index,
    )
    .map(({ product }) => product);
}
