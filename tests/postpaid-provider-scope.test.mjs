import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { resolveProviderName, sameProviderName, providerGroupKey } from '../src/lib/provider-alias.ts';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isPostpaidProduct, isPostpaidCategory, postpaidCategoriesOf } from '../src/lib/product-kind.ts';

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

const gridSource = await readFile(new URL('../src/components/ProductCategoryGrid.tsx', import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
function renderGrid(products, variant = 'home', role = 'user') {
  const compiledModule = { exports: {} };
  const mocks = {
    'next/link': ({ children, ...props }) => createElement('a', props, children),
    '@/context/PPOBContext': { usePPOB: () => ({ products, role }) },
    '@/components/ui/card': { Card: ({ children, ...props }) => createElement('div', props, children) },
    '@/components/ProviderCard': (props) => createElement('a', { href: props.href, 'data-count': props.count, 'data-price': props.fromPrice },
      props.imageUrl && createElement('img', { src: props.imageUrl, alt: '' }), props.name),
    '@/lib/product-categories': {
      PRODUCT_CATEGORY_ORDER: ['pulsa', 'tagihan'], PRODUCT_CATEGORY_GROUPS: [],
      productCategoryItem: (category) => ({ label: category, icon: () => null }),
    },
    '@/lib/product-kind': { isPostpaidProduct, isPostpaidCategory, postpaidCategoriesOf },
    '@/lib/provider-alias': { providerGroupKey, resolveProviderName },
  };
  const compiled = ts.transpileModule(gridSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', compiled)((name) => mocks[name] ?? require(name), compiledModule, compiledModule.exports);
  return renderToStaticMarkup(createElement(compiledModule.exports.default, { variant }));
}

test('postpaid shelf renders logo cards linked straight to scoped checkout from either origin', () => {
  const base = { status: 'active', productKind: 'postpaid', category: 'tagihan', operator: 'BYU', providerAlias: 'by.U', sellPriceUser: 2000, sellPriceAgent: 1500 };
  const products = [
    { ...base, id: 'first', providerIconUrl: '/byu.png' },
    { ...base, id: 'alias', operator: 'other-vendor', sellPriceUser: 500, sellPriceAgent: 400 },
    { ...base, id: 'inactive', status: 'inactive', sellPriceUser: 1 },
    { ...base, id: 'custom', customCategoryId: '1', customCategorySlug: 'air & listrik', customCategoryName: 'Air' },
    { ...base, id: 'prepaid', productKind: 'prepaid', category: 'pulsa', providerAlias: 'Prepaid' },
  ];
  for (const variant of ['home', 'index']) {
    const html = renderGrid(products, variant);
    assert.ok(html.includes(`/checkout/tagihan/by.U?from=${variant === 'home' ? 'home' : 'all'}`));
    assert.match(html, /data-count="2" data-price="Rp 500"/);
    assert.match(html, /src="\/byu.png"/);
    assert.match(html, /\/checkout\/air%20%26%20listrik\/by.U/);
    assert.doesNotMatch(html, /\?provider=|\/checkout\/pulsa/);
  }
  assert.match(renderGrid(products, 'home', 'agent'), /data-price="Rp 400"/);
  assert.doesNotMatch(renderGrid([]), /\/checkout\//);
});

test('inquiry fields render without an intermediate selection button', () => {
  assert.doesNotMatch(source, /selectedBillProductId/);
  assert.match(source, /products=\{\[billProduct\]\}/);
});
