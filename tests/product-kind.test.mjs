import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isPostpaidCategory,
  isPostpaidProduct,
  postpaidCategoriesOf,
} from '../src/lib/product-kind.ts';
import { decodeRouteCategory } from '../src/lib/product-categories.ts';

test('decodeRouteCategory turns an encoded segment back into the stored category name', () => {
  // Next passes the raw URL segment, so a category with a space would never
  // match "Paket SMS & Telpon" and the page rendered "Kategori tidak ditemukan".
  assert.equal(
    decodeRouteCategory('Paket%20SMS%20%26%20Telpon'),
    'Paket SMS & Telpon',
  );
  assert.equal(decodeRouteCategory('pulsa'), 'pulsa');
  assert.equal(decodeRouteCategory('Paket SMS & Telpon'), 'Paket SMS & Telpon');
  // A stray "%" is not a valid escape and must not throw.
  assert.equal(decodeRouteCategory('100%'), '100%');
});

test('postpaid classification comes from product kind, not its category', () => {
  assert.equal(isPostpaidProduct({ category: 'tagihan', productKind: 'regular' }), false);
  assert.equal(isPostpaidProduct({ category: 'pulsa', productKind: 'postpaid' }), true);
  assert.equal(isPostpaidProduct({ category: 'tagihan', productKind: 'postpaid' }), true);
  assert.equal(isPostpaidProduct({ category: 'tagihan' }), false);
});

test('postpaidCategoriesOf lists only categories with an active postpaid product', () => {
  const categories = postpaidCategoriesOf([
    { status: 'active', category: 'pln', productKind: 'postpaid' },
    { status: 'active', category: 'pulsa', productKind: 'regular' },
    { status: 'inactive', category: 'game', productKind: 'postpaid' },
    { status: 'active', category: 'tagihan', customCategorySlug: 'tagihan-air', productKind: 'postpaid' },
  ]);
  assert.deepEqual([...categories].sort(), ['pln', 'tagihan-air']);
});

test('isPostpaidCategory keeps Tagihan postpaid and leaves prepaid categories alone', () => {
  const categories = postpaidCategoriesOf([
    { status: 'active', category: 'pln', productKind: 'postpaid' },
  ]);
  // Built-in Tagihan is postpaid even when no row currently says so.
  assert.equal(isPostpaidCategory('tagihan', new Set()), true);
  assert.equal(isPostpaidCategory('pln', categories), true);
  // A prepaid category never becomes postpaid by association.
  assert.equal(isPostpaidCategory('pulsa', categories), false);
  assert.equal(isPostpaidCategory('game', categories), false);
});
