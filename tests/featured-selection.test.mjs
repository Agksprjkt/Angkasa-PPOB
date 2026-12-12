import assert from 'node:assert/strict';
import test from 'node:test';
import { featuredProviderKey, selectFeaturedProviders } from '../src/lib/featured-selection.ts';

const first = { category: 'data', operator: 'XL' };
const second = { category: 'data', operator: 'Axis' };
const ranked = [first, second];
const active = new Map(ranked.map((row) => [featuredProviderKey(row), row]));
const rows = [{ category: 'data', operator: ' axis ' }, { category: 'game', operator: 'XL' }];

test('pending or failed config never shows automatic picks during refresh', () => {
  for (const state of [null, 'error']) assert.deepEqual(selectFeaturedProviders(state, active, ranked), []);
  assert.deepEqual(selectFeaturedProviders({ mode: 'manual', rows }, active, ranked), [second]);
});

test('off mode never selects featured providers', () => {
  assert.deepEqual(selectFeaturedProviders({ mode: 'off', rows }, active, ranked), []);
});

test('manual excludes unavailable picks without falling back', () => {
  for (const unavailable of [[], rows.slice(1)]) {
    assert.deepEqual(selectFeaturedProviders({ mode: 'manual', rows: unavailable }, active, ranked), []);
  }
});

test('auto ignores picks and semi keeps picks ahead of ranking', () => {
  assert.deepEqual(selectFeaturedProviders({ mode: 'auto', rows }, active, ranked), ranked);
  assert.deepEqual(selectFeaturedProviders({ mode: 'semi', rows }, active, ranked), [second, first]);
});
