import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const checkout = await readFile(new URL('../src/app/checkout/[category]/[provider]/page.tsx', import.meta.url), 'utf8');
const admin = await readFile(new URL('../src/components/ProductManagementPanel.tsx', import.meta.url), 'utf8');

test('provider description renders immediately in Detail; blank description keeps category steps', () => {
  assert.match(checkout, /provider\?\.providerDescription\?\.trim\(\)/);
  assert.match(checkout, /\{provider\.providerDescription\}/);
  assert.match(checkout, /\(orderSteps\[category\] \?\? defaultOrderSteps\)/);
  const guide = checkout.slice(checkout.indexOf('id="provider-order-guide"'), checkout.indexOf('id="provider-order-guide"') + 1200);
  assert.doesNotMatch(guide, /selectedProduct\?\.description/);
});

test('admin catalog includes provider descriptions for the storefront preview', async () => {
  const route = await readFile(new URL('../src/app/api/admin/products/route.ts', import.meta.url), 'utf8');
  assert.match(route, /description: productProviderSettings\.description/);
  assert.match(route, /providerDescription:\s*descriptionByName\.get\(/);
  assert.equal((checkout.match(/\{provider\.providerDescription\}/g) ?? []).length, 1, 'description belongs only inside Detail');
});

test('admin saves per-product instruction through existing description field', () => {
  assert.match(admin, /description: product\.description \?\? ''/);
  assert.match(admin, /description: productDraft\.description\.trim\(\)/);
  assert.match(admin, /aria-label=\{`Instruksi transaksi \$\{product\.name\}`\}/);
});
