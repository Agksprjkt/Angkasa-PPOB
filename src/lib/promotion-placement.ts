// One promotions table feeds three storefront surfaces, so the rules for each
// surface live here and are shared by the admin API and the panel form.
export const promotionPlacements = ['slider', 'marquee', 'popup'] as const;

export type PromotionPlacement = (typeof promotionPlacements)[number];

export function isPromotionPlacement(value: unknown): value is PromotionPlacement {
  return typeof value === 'string' && (promotionPlacements as readonly string[]).includes(value);
}

export type PlacementProblem =
  | 'INVALID_PLACEMENT'
  | 'MARQUEE_NEEDS_TEXT'
  | 'POPUP_NEEDS_IMAGE'
  | null;

type PlacementInput = {
  title: string;
  imageUrl: string;
};

// A marquee is text only, and a popup with no image has nothing to show, so the
// form is rejected with the reason instead of saving a row that never renders.
export function promotionPlacementProblem(
  placement: unknown,
  { title, imageUrl }: PlacementInput,
): PlacementProblem {
  if (!isPromotionPlacement(placement)) return 'INVALID_PLACEMENT';
  if (placement === 'marquee') return title.trim() ? null : 'MARQUEE_NEEDS_TEXT';
  if (placement === 'popup') return imageUrl.trim() ? null : 'POPUP_NEEDS_IMAGE';
  return null;
}

// A marquee may be plain text with no destination, so an empty target is valid
// there and only there.
export function allowsEmptyTarget(placement: unknown) {
  return placement === 'marquee';
}
