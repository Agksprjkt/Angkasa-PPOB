import assert from 'node:assert/strict';
import test from 'node:test';
import { getCategory } from '../src/lib/digiflazz-category.ts';

test('known vendor categories retain built-in catalog groups', () => {
  assert.equal(getCategory('Pulsa'), 'pulsa');
  assert.equal(getCategory('Pascabayar'), 'tagihan');
});

test('unknown vendor categories survive normalization for future syncs', () => {
  assert.equal(getCategory('Telfon'), 'Telfon');
  assert.equal(getCategory('  Data Internet  '), 'data');
  assert.equal(getCategory('  '), null);
  assert.equal(getCategory('x'.repeat(81)), null);
  assert.equal(getCategory(null), null);
});
