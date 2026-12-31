import assert from 'node:assert/strict';
import test from 'node:test';
import { phoneProviders, readPurchasePhone, validatePurchasePhone } from '../src/lib/phone-purchase.ts';

test('purchase validation normalizes phone formats and rejects malformed or non-mobile destinations', () => {
  for (const phone of ['085612345678', '+62 856-1234-5678', '6285612345678', '85612345678']) {
    assert.deepEqual(validatePurchasePhone(phone), { number: '085612345678', operator: 'Indosat' });
  }
  for (const phone of [null, {}, 'letters085612345678', '02112345678', '08', '085612345678901', '08+5612345678']) {
    assert.equal(validatePurchasePhone(phone), null);
  }
  assert.deepEqual(validatePurchasePhone('089112345678'), { number: '089112345678', operator: null });
  assert.equal(validatePurchasePhone('083812345678').operator, 'AXIS');
});

test('purchase validation distinguishes by.U from other Telkomsel 0851 numbers', () => {
  for (const [phone, number] of [
    ['085151234567', '085151234567'],
    ['6285151234567', '085151234567'],
    ['+62 8515 123 4567', '085151234567'],
    ['085171140818', '085171140818'],
  ]) {
    assert.deepEqual(validatePurchasePhone(phone), { number, operator: 'by.U' });
  }
  const products = [
    { category: 'pulsa', status: 'active', operator: 'Telkomsel' },
    { category: 'pulsa', status: 'active', operator: 'vendor-brand', providerAlias: 'by.U' },
  ];
  assert.deepEqual(phoneProviders(products, 'pulsa', 'by.U'), ['by.U']);
  assert.equal(validatePurchasePhone('0851'), null);
  assert.deepEqual(validatePurchasePhone('085123456789'), {
    number: '085123456789',
    operator: 'Telkomsel',
  });
});

test('operator routing respects aliases and storefront groups without offering unavailable services', () => {
  const base = { category: 'pulsa', status: 'active', operator: 'INDOSAT' };
  const products = [base, { ...base, operator: 'vendor-brand', providerAlias: 'Indosat' },
    { ...base, storefrontGroup: 'IM3' }, { ...base, category: 'data', operator: 'Telkomsel' },
    { ...base, status: 'inactive', operator: 'Telkomsel' },
    { ...base, productKind: 'postpaid', operator: 'Telkomsel' },
    { ...base, customCategoryId: 'custom', operator: 'Telkomsel' }];
  assert.deepEqual(phoneProviders(products, 'pulsa', 'Telkomsel'), []);
  assert.deepEqual(phoneProviders(products, 'pulsa', 'indosat'), ['IM3', 'INDOSAT']);
  assert.ok(phoneProviders(products, 'pulsa').includes('IM3'));
});

test('checkout handoff is scoped to category/provider and expires without leaking into another checkout', () => {
  const now = Date.now();
  const value = { number: '+6285612345678', category: 'pulsa', provider: 'INDOSAT', createdAt: now };
  const raw = JSON.stringify(value);
  assert.equal(readPurchasePhone(raw, 'pulsa', 'Indosat', now), '085612345678');
  assert.equal(readPurchasePhone(raw, 'data', 'Indosat', now), '');
  assert.equal(readPurchasePhone(raw, 'pulsa', 'XL', now), '');
  assert.equal(readPurchasePhone(raw, 'pulsa', 'Indosat', now + 1800001), '');
  for (const invalid of ['broken', 'null', '{}', JSON.stringify({ ...value, number: 'bad' })]) {
    assert.equal(readPurchasePhone(invalid, 'pulsa', 'Indosat', now), '');
  }
});
