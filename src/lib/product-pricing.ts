// Badge percent for a strikethrough price. A card with no real discount must not
// get a badge, so anything at or below the selling price returns null. Clamped to
// 1..99 because "-0%" and "-100%" read as a bug, not a bargain.
export function discountPercent(price: number, compareAtPrice?: number | null) {
  if (!compareAtPrice || compareAtPrice <= price || price < 0) return null;
  const percent = Math.round((1 - price / compareAtPrice) * 100);
  return Math.min(99, Math.max(1, percent));
}

export function calculateMarkup(basePrice: number, sellPrice: number) {
  const amount = sellPrice - basePrice;
  return {
    amount,
    percentage: basePrice > 0 ? (amount / basePrice) * 100 : null,
  };
}
