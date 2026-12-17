import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isPostpaidCategory,
  isPostpaidProduct,
  postpaidCategoriesOf,
} from '../src/lib/product-kind.ts';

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
