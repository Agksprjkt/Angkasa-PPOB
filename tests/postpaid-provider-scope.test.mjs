import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { resolveProviderName, sameProviderName } from '../src/lib/provider-alias.ts';
import { isPostpaidProduct } from '../src/lib/product-kind.ts';

const source = await readFile(new URL('../src/components/ProductCatalog.tsx', import.meta.url), 'utf8');
const predicate = source.match(/const billProducts = useMemo\(\s*\(\) => products\.filter\(([\s\S]*?)\),\s*\[products, activeCategory, view, initialOperator\]/)?.[1];
assert.ok(predicate);
const select = new Function('products', 'activeCategory', 'view', 'initialOperator', 'sameProviderName', 'resolveProviderName', 'isPostpaidProduct', `return products.filter(${predicate});`);

test('postpaid inquiry stays in the selected provider, including custom categories and aliases', () => {
  const base = { status: 'active', productKind: 'postpaid', category: 'tagihan' };
  const products = [
    { ...base, id: 'pln', operator: 'PLN' },
    { ...base, id: 'byu', operator: 'BYU', providerAlias: 'by.U' },
    { ...base, id: 'inactive', operator: 'BYU', providerAlias: 'by.U', status: 'inactive' },
    { ...base, id: 'custom', operator: 'BYU', storefrontGroup: 'by.U', customCategoryId: '1', customCategorySlug: 'paket' },
  ];
  const run = (category, view, provider) => select(products, category, view, provider, sameProviderName, resolveProviderName, isPostpaidProduct).map(p => p.id);
  assert.deepEqual(run('tagihan', 'provider', 'by.U'), ['byu']);
  assert.deepEqual(run('paket', 'provider', 'by.U'), ['custom']);
  assert.deepEqual(run('tagihan', 'browse', undefined), ['pln', 'byu']);
});

test('inquiry fields render without an intermediate selection button', () => {
  assert.doesNotMatch(source, /selectedBillProductId/);
  assert.match(source, /products=\{\[billProduct\]\}/);
});
