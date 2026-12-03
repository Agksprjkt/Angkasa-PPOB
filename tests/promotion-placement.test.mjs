import assert from 'node:assert/strict';
import test from 'node:test';

import {
  allowsEmptyTarget,
  isPromotionPlacement,
  promotionPlacementProblem,
  promotionPlacements,
} from '../src/lib/promotion-placement.ts';

test('only the three storefront surfaces are placements', () => {
  assert.deepEqual([...promotionPlacements], ['slider', 'marquee', 'popup']);
  assert.equal(isPromotionPlacement('popup'), true);
  assert.equal(isPromotionPlacement('header'), false);
  assert.equal(isPromotionPlacement(null), false);
});

test('a marquee needs text but no image', () => {
  assert.equal(promotionPlacementProblem('marquee', { title: 'Promo 40%', imageUrl: '' }), null);
  assert.equal(promotionPlacementProblem('marquee', { title: '   ', imageUrl: '' }), 'MARQUEE_NEEDS_TEXT');
});

test('a popup needs an image', () => {
  assert.equal(
    promotionPlacementProblem('popup', { title: '', imageUrl: '/api/promotion-assets/a.png' }),
    null,
  );
  assert.equal(promotionPlacementProblem('popup', { title: 'Promo', imageUrl: '' }), 'POPUP_NEEDS_IMAGE');
});

test('a slider keeps the old rules', () => {
  assert.equal(promotionPlacementProblem('slider', { title: 'Promo', imageUrl: '' }), null);
  assert.equal(promotionPlacementProblem('slider', { title: '', imageUrl: '' }), null);
});

test('an unknown placement is rejected', () => {
  assert.equal(promotionPlacementProblem('carousel', { title: 'x', imageUrl: '' }), 'INVALID_PLACEMENT');
});

test('only a marquee may have no target', () => {
  assert.equal(allowsEmptyTarget('marquee'), true);
  assert.equal(allowsEmptyTarget('slider'), false);
  assert.equal(allowsEmptyTarget('popup'), false);
});
