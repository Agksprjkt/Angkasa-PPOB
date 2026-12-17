import assert from 'node:assert/strict';
import test from 'node:test';

import { isPostpaidProduct } from '../src/lib/product-kind.ts';

test('postpaid classification comes from product kind, not its category', () => {
  assert.equal(isPostpaidProduct({ category: 'tagihan', productKind: 'regular' }), false);
  assert.equal(isPostpaidProduct({ category: 'pulsa', productKind: 'postpaid' }), true);
  assert.equal(isPostpaidProduct({ category: 'tagihan', productKind: 'postpaid' }), true);
  assert.equal(isPostpaidProduct({ category: 'tagihan' }), false);
});
