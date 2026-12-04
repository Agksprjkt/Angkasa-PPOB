import assert from 'node:assert/strict';
import test from 'node:test';

import { discountPercent } from '../src/lib/product-pricing.ts';

test('a strikethrough price yields the rounded discount percent', () => {
  assert.equal(discountPercent(10_000, 12_000), 17);
  assert.equal(discountPercent(75_000, 100_000), 25);
});

test('no real discount means no badge', () => {
  assert.equal(discountPercent(10_000, 10_000), null);
  assert.equal(discountPercent(10_000, 9_000), null);
  assert.equal(discountPercent(10_000, null), null);
  assert.equal(discountPercent(10_000, undefined), null);
  assert.equal(discountPercent(10_000, 0), null);
});

test('the percent stays inside 1..99 for extreme discounts', () => {
  assert.equal(discountPercent(10_000, 10_001), 1);
  assert.equal(discountPercent(100, 10_000), 99);
  assert.equal(discountPercent(0, 50_000), 99);
});
