export type GameProductGroup = 'Promo' | 'Membership' | 'Lainnya';

// Display order only; the pills themselves come from the data so a group with no
// product in the current scope is not rendered at all.
const GAME_GROUP_ORDER: GameProductGroup[] = ['Promo', 'Membership', 'Lainnya'];

// The promo/membership marker usually lives in the vendor series ("Tipe"), not in
// the name: "Mingguan + 20 Diamond" carries it only in the variant. Reading the
// name alone left those rows in "Lainnya".
export function getGameProductGroup(product: {
  name: string;
  description?: string | null;
  variant?: string | null;
  promoBadge?: string | null;
}): GameProductGroup {
  const text = [product.name, product.description, product.variant, product.promoBadge]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('id-ID');
  if (text.includes('membership') || text.includes('member') || text.includes('pass')) {
    return 'Membership';
  }
  if (text.includes('promo') || text.includes('event')) return 'Promo';
  return 'Lainnya';
}

// "Semua" is the default selection and always leads the row. A group only gets a
// pill when it actually holds a product, otherwise the storefront showed empty
// filters such as "Promo (0)".
export function buildGameProductGroups<T extends Parameters<typeof getGameProductGroup>[0]>(
  products: readonly T[],
): { label: string; count: number }[] {
  const counts = new Map<GameProductGroup, number>();
  for (const product of products) {
    const group = getGameProductGroup(product);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [
    { label: 'Semua', count: products.length },
    ...GAME_GROUP_ORDER
      .filter((group) => (counts.get(group) ?? 0) > 0)
      .map((group) => ({ label: group, count: counts.get(group) ?? 0 })),
  ];
}
