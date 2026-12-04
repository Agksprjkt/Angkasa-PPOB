import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProductOutageMessage } from '../src/lib/telegram-outage-message.ts';

test('outage alert names vendor and products and caps listed products', () => {
  const products = Array.from({ length: 21 }, (_, index) => ({
    name: `Product ${index + 1}`,
    vendorCode: `P${index + 1}`,
    reason: 'Vendor outage',
  }));
  const message = buildProductOutageMessage('Digiflazz', products);
  assert.match(message, /Digiflazz/);
  assert.match(message, /21 produk/);
  assert.match(message, /Product 20/);
  assert.doesNotMatch(message, /Product 21/);
  assert.match(message, /1 produk lainnya/);
});
