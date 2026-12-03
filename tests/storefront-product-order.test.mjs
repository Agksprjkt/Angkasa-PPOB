import assert from 'node:assert/strict';
import test from 'node:test';

import { sortStorefrontProducts } from '../src/lib/storefront-product-order.ts';

const product = (name, sellPriceUser, compareAtPrice = null, sellPriceAgent = sellPriceUser) => ({
  name,
  sellPriceUser,
  sellPriceAgent,
  compareAtPrice,
});

test('discounted products are listed before regular products, then by active price', () => {
  const products = [
    product('Regular murah', 1000),
    product('Promo mahal', 5000, 6000),
    product('Promo murah', 2000, 3000),
    product('Regular mahal', 9000),
  ];

  assert.deepEqual(
    sortStorefrontProducts(products, false).map(({ name }) => name),
    ['Promo murah', 'Promo mahal', 'Regular murah', 'Regular mahal'],
  );
});

test('agent price determines both discount priority and ascending order', () => {
  const products = [
    product('Promo untuk umum saja', 1000, 2000, 3000),
    product('Promo untuk agen', 4000, 5000, 2500),
    product('Termurah agen', 1500, null, 1200),
  ];

  assert.deepEqual(
    sortStorefrontProducts(products, true).map(({ name }) => name),
    ['Promo untuk agen', 'Termurah agen', 'Promo untuk umum saja'],
  );
});

test('equal prices sort by name and preserve input order for exact ties without mutating input', () => {
  const products = [
    product('Beta', 1000),
    product('Alpha', 1000),
    product('Alpha', 1000),
  ];

  assert.deepEqual(
    sortStorefrontProducts(products, false),
    [products[1], products[2], products[0]],
  );
  assert.equal(products[0].name, 'Beta');
});
