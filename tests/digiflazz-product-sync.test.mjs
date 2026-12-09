import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateDigiflazzSellPrices } from '../src/lib/digiflazz-product-pricing.ts';
import {
  getNextDigiflazzProductSyncAt,
  isDigiflazzProductSyncDue,
  parseProductSyncInterval,
  resolveProductSyncInterval,
} from '../src/lib/digiflazz-product-sync-schedule.ts';
import { clampToSyncWindow, defaultOperationalHours, isSyncAllowed } from '../src/lib/operational-hours.ts';
import { resolveVariant } from '../src/lib/product-variant.ts';

test('product type comes from the Digiflazz type field', () => {
  assert.deepEqual(
    resolveVariant({ type: 'Combo Lite', productName: 'XL Combo Lite S', category: 'data' }),
    { variant: 'Combo Lite', source: 'type' },
  );
  assert.deepEqual(
    resolveVariant({ type: 'FlexMax', productName: 'XL Data FlexMax 6 GB', category: 'data' }),
    { variant: 'FlexMax', source: 'type' },
  );
});

test('generic types fall back to the product name, longest keyword first', () => {
  assert.deepEqual(
    resolveVariant({ type: 'Umum', productName: 'XL Xtra Combo Flex S 28 Hari', category: 'data' }),
    { variant: 'Xtra Combo Flex', source: 'name' },
  );
  assert.deepEqual(
    resolveVariant({ type: null, productName: 'XL FlexMax 10 GB', category: 'data' }),
    { variant: 'Flexmax', source: 'name' },
  );
});

test('flat categories never get a product type', () => {
  for (const category of ['pulsa', 'pln', 'ewallet', 'tagihan', 'game']) {
    assert.deepEqual(
      resolveVariant({ type: 'Combo Lite', productName: 'XL Combo Lite', category }),
      { variant: null, source: 'none' },
    );
  }
});

test('unmatched names leave the type empty instead of guessing', () => {
  assert.deepEqual(
    resolveVariant({ type: '-', productName: 'XL 10 GB', category: 'data' }),
    { variant: null, source: 'none' },
  );
});

test('sync pricing applies customer and Member markups independently', () => {
  assert.deepEqual(
    calculateDigiflazzSellPrices(
      10_000,
      { basePrice: 9_000, sellPriceUser: 9_500, sellPriceAgent: 9_200 },
      {
        pricingType: 'percent',
        pricingValue: 10,
        memberPricingType: 'fixed',
        memberPricingValue: 300,
      },
    ),
    { sellPriceUser: 11_000, sellPriceAgent: 10_300 },
  );
});

test('sync pricing preserves separate existing nominal markups without provider rules', () => {
  assert.deepEqual(
    calculateDigiflazzSellPrices(
      12_000,
      { basePrice: 10_000, sellPriceUser: 10_500, sellPriceAgent: 10_200 },
      undefined,
    ),
    { sellPriceUser: 12_500, sellPriceAgent: 12_200 },
  );
});

test('new products start at provider cost when no markup rule exists', () => {
  assert.deepEqual(
    calculateDigiflazzSellPrices(8_000, undefined, undefined),
    { sellPriceUser: 8_000, sellPriceAgent: 8_000 },
  );
});

test('auto-sync becomes due only when enabled and its timestamp has arrived', () => {
  const now = new Date('2026-11-15T00:00:00.000Z');
  assert.equal(isDigiflazzProductSyncDue(false, null, now), false);
  assert.equal(isDigiflazzProductSyncDue(true, null, now), true);
  assert.equal(
    isDigiflazzProductSyncDue(true, '2026-11-16T00:00:00.000Z', now),
    false,
  );
  assert.equal(
    isDigiflazzProductSyncDue(true, '2026-11-14T00:00:00.000Z', now),
    true,
  );
  assert.equal(isDigiflazzProductSyncDue(true, 'invalid', now), true);
});

test('auto-sync schedule accepts a 30-minute interval', () => {
  const start = new Date('2026-11-15T00:00:00.000Z');
  const next = getNextDigiflazzProductSyncAt(start, '30m');
  assert.equal(next.toISOString(), '2026-11-15T00:30:00.000Z');
  assert.equal(isDigiflazzProductSyncDue(true, next.toISOString(), next), true);
});

test('auto-sync interval adds the selected day intervals', () => {
  const start = new Date('2026-11-15T00:00:00.000Z');
  assert.equal(
    getNextDigiflazzProductSyncAt(start, '14d').toISOString(),
    '2026-11-29T00:00:00.000Z',
  );
  assert.equal(
    getNextDigiflazzProductSyncAt(start, '30d').toISOString(),
    '2026-12-15T00:00:00.000Z',
  );
});

test('saved day-based interval values stay compatible with explicit interval IDs', () => {
  assert.equal(parseProductSyncInterval('30m'), '30m');
  assert.equal(parseProductSyncInterval('7d'), '7d');
  assert.equal(parseProductSyncInterval('1'), '1d');
  assert.equal(parseProductSyncInterval('14'), '14d');
  assert.equal(parseProductSyncInterval('invalid'), null);
});

test('a next run landing in the cutoff minutes is pushed to the 05:00 window', () => {
  const config = defaultOperationalHours;
  // 22:00Z is 05:00 WIB and 15:00Z is 22:00 WIB, so a config finishing at
  // 15:30Z (22:30 WIB) would otherwise schedule a run at 22:30 instead of 05:00.
  const completedAt = new Date('2026-11-15T15:30:00.000Z');
  const naive = getNextDigiflazzProductSyncAt(completedAt, '30m');
  assert.equal(naive.toISOString(), '2026-11-15T16:00:00.000Z', 'the raw interval lands at 23:00 WIB');
  assert.equal(isSyncAllowed(naive, config), false);
  assert.equal(
    clampToSyncWindow(naive, config).toISOString(),
    '2026-11-15T22:00:00.000Z',
    'the clamp moves it to 05:00 WIB',
  );
});

test('a next run already inside the window is left alone', () => {
  const config = defaultOperationalHours;
  const naive = getNextDigiflazzProductSyncAt(new Date('2026-11-15T03:00:00.000Z'), '30m');
  assert.equal(clampToSyncWindow(naive, config).toISOString(), naive.toISOString());
});

test('explicit interval wins unless a legacy day override comes from the environment', () => {
  assert.deepEqual(
    resolveProductSyncInterval({
      currentValue: '30m',
      currentSource: 'dashboard',
      legacyValue: '7',
      legacySource: 'dashboard',
      defaultValue: '1d',
    }),
    {
      interval: '30m',
      intervalSource: 'dashboard',
      intervalEditable: true,
    },
  );
  assert.deepEqual(
    resolveProductSyncInterval({
      currentValue: '30m',
      currentSource: 'dashboard',
      legacyValue: '14',
      legacySource: 'environment',
      defaultValue: '1d',
    }),
    {
      interval: '14d',
      intervalSource: 'environment',
      intervalEditable: false,
    },
  );
});
