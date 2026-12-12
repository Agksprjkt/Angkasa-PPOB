export function parseFlashSaleProductIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = [...new Set(value
    .filter((id): id is string => typeof id === 'string')
    .map((id) => id.trim())
    .filter(Boolean))];
  return ids.length > 0 && ids.length <= 100 ? ids : null;
}
