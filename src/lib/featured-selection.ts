type Provider = { category: string; operator: string };
export type FeaturedSelection = { mode: 'off' | 'auto' | 'manual' | 'semi'; rows: Provider[]; profitProductOperators?: string[] };

export function featuredProviderKey({ category, operator }: Provider) {
  return `${category}:${operator.trim().toLocaleLowerCase('id-ID')}`;
}

export function selectFeaturedProviders<T>(
  selection: FeaturedSelection | 'error' | null,
  active: ReadonlyMap<string, T>,
  ranked: T[],
): T[] {
  if (!selection || selection === 'error' || selection.mode === 'off') return [];
  if (selection.mode === 'auto') return ranked.slice(0, 6);
  const picked = new Set<T>();
  for (const row of selection.rows) {
    const match = active.get(featuredProviderKey(row));
    if (match !== undefined) picked.add(match);
  }
  if (selection.mode === 'semi') ranked.forEach((entry) => picked.add(entry));
  return [...picked].slice(0, 6);
}
