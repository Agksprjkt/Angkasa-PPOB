export type DataProductGroup = 'Harian' | 'Mingguan' | 'Bulanan' | 'Lainnya';

type DataProduct = {
  name: string;
  description?: string | null;
  sellPriceUser: number;
  sellPriceAgent?: number | null;
  compareAtPrice?: number | null;
};

type ParsedDataProduct = {
  group: DataProductGroup;
  duration: number | null;
  quota: number | null;
};

export function parseDataProduct(product: Pick<DataProduct, 'name' | 'description'>): ParsedDataProduct {
  const text = `${product.name} ${product.description ?? ''}`;
  const durationMatch = text.match(/\b(\d{1,3})\s*(hari|hr|day|days)\b/i) ??
    text.match(/\b(\d{1,3})\s*(?:h|d)\b/i);
  const quotaMatch = text.match(/\b(\d+(?:[.,]\d+)?)\s*(gb|giga(?:byte)?)\b/i);
  const duration = durationMatch ? Number(durationMatch[1]) : null;
  const group: DataProductGroup = duration !== null && duration >= 1 && duration <= 5
    ? 'Harian'
    : duration !== null && duration >= 7 && duration <= 14
      ? 'Mingguan'
      : duration !== null && duration >= 28 && duration <= 30
        ? 'Bulanan'
        : 'Lainnya';

  return {
    group,
    duration,
    quota: quotaMatch ? Number(quotaMatch[1].replace(',', '.')) : null,
  };
}

export function groupAndSortDataProducts<T extends DataProduct>(products: readonly T[], isAgent: boolean) {
  const order: DataProductGroup[] = ['Harian', 'Mingguan', 'Bulanan', 'Lainnya'];
  return order.flatMap((group) => {
    const items = products
      .map((product, index) => ({ product, index, ...parseDataProduct(product) }))
      .filter((item) => item.group === group)
      .sort((a, b) =>
        (a.duration ?? Number.MAX_SAFE_INTEGER) - (b.duration ?? Number.MAX_SAFE_INTEGER) ||
        (a.quota ?? Number.MAX_SAFE_INTEGER) - (b.quota ?? Number.MAX_SAFE_INTEGER) ||
        (isAgent ? a.product.sellPriceAgent ?? a.product.sellPriceUser : a.product.sellPriceUser) -
          (isAgent ? b.product.sellPriceAgent ?? b.product.sellPriceUser : b.product.sellPriceUser) ||
        a.product.name.localeCompare(b.product.name, 'id') ||
        a.index - b.index,
      )
      .map(({ product }) => product);
    return items.length ? [{ group, products: items }] : [];
  });
}
