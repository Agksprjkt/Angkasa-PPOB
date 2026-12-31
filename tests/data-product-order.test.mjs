import assert from 'node:assert/strict';
import test from 'node:test';
import { groupAndSortDataProducts } from '../src/lib/data-product-order.ts';

const product = (name, sellPriceUser) => ({ name, sellPriceUser });

test('groups data products by duration and orders duration, quota, then price', () => {
  const grouped = groupAndSortDataProducts([
    product('Paket 10 GB 30 Hari', 25000),
    product('Paket 2 GB 7 Hari', 12000),
    product('Paket 1 GB 7 Hari', 11000),
    product('Paket 1 GB 3 Hari', 5000),
  ], false);

  assert.deepEqual(grouped.map(({ group, products }) => [group, products.map(({ name }) => name)]), [
    ['Harian', ['Paket 1 GB 3 Hari']],
    ['Mingguan', ['Paket 1 GB 7 Hari', 'Paket 2 GB 7 Hari']],
    ['Bulanan', ['Paket 10 GB 30 Hari']],
  ]);
});

test('keeps durations outside the configured ranges in a visible fallback group', () => {
  const grouped = groupAndSortDataProducts([
    product('Paket tanpa detail', 1000),
    product('Paket 10 GB 20 Hari', 20000),
  ], false);
  assert.equal(grouped.at(-1)?.group, 'Lainnya');
  assert.equal(grouped.at(-1)?.products.length, 2);
});
