import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchActivePromotions } from '../src/lib/promotion-feed.ts';

import {
  allowsEmptyTarget,
  isPromotionPlacement,
  promotionPlacementProblem,
  promotionPlacements,
} from '../src/lib/promotion-placement.ts';

test('campaign is a storefront placement alongside the existing surfaces', () => {
  assert.deepEqual([...promotionPlacements], ['slider', 'marquee', 'popup', 'campaign']);
  assert.equal(isPromotionPlacement('campaign'), true);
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

test('a campaign needs a title or image and a destination', () => {
  assert.equal(promotionPlacementProblem('campaign', { title: 'Token hingga 20%', imageUrl: '' }), null);
  assert.equal(promotionPlacementProblem('campaign', { title: '', imageUrl: '' }), 'CAMPAIGN_NEEDS_CONTENT');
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

test('concurrent promotion reads share one request, including when one consumer unmounts', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ banners: [] }));
  const controller = new AbortController();
  const unmounted = assert.rejects(fetchActivePromotions(controller.signal), { name: 'AbortError' });
  const others = Promise.all([fetchActivePromotions(), fetchActivePromotions()]);
  controller.abort();
  await unmounted;
  assert.deepEqual(await others, [[], []]);
  assert.equal(fetchMock.mock.callCount(), 1);
  await fetchActivePromotions();
  assert.equal(fetchMock.mock.callCount(), 2);
});
