import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseVariantPricingRules,
  resolvePricingValues,
} from '../src/lib/product-pricing-rules.ts';

test('variant pricing rule overrides provider fallback', () => {
  const rules = parseVariantPricingRules(JSON.stringify([{
    variant: 'Unlimited 5G',
    pricingType: 'percent',
    pricingValue: 10,
    memberPricingType: 'fixed',
    memberPricingValue: 500,
  }]));

  assert.deepEqual(resolvePricingValues(10000, 'Unlimited 5G', rules, {
    pricingType: 'percent',
    pricingValue: 5,
    memberPricingType: 'fixed',
    memberPricingValue: 100,
  }), {
    sellPriceUser: 11000,
    sellPriceAgent: 10500,
  });
});

test('unmatched variant keeps provider fallback', () => {
  const rules = parseVariantPricingRules(JSON.stringify([{
    variant: 'Unlimited 5G',
    pricingType: 'percent',
    pricingValue: 10,
    memberPricingType: 'percent',
    memberPricingValue: 10,
  }]));

  assert.deepEqual(resolvePricingValues(10000, 'Unlimited', rules, {
    pricingType: 'fixed',
    pricingValue: 100,
    memberPricingType: 'fixed',
    memberPricingValue: 50,
  }), {
    sellPriceUser: 10100,
    sellPriceAgent: 10050,
  });
});

test('variant matching is case insensitive', () => {
  const rules = parseVariantPricingRules(JSON.stringify([{
    variant: 'Unlimited 5G',
    pricingType: 'fixed',
    pricingValue: 100,
    memberPricingType: 'fixed',
    memberPricingValue: 50,
  }]));

  assert.deepEqual(resolvePricingValues(10000, ' unlimited 5g ', rules, {
    pricingType: 'fixed',
    pricingValue: 10,
    memberPricingType: 'fixed',
    memberPricingValue: 10,
  }), {
    sellPriceUser: 10100,
    sellPriceAgent: 10050,
  });
});
