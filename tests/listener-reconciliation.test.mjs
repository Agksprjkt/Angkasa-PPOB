import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decideProviderRefundTarget,
  resolveListenerStatusQuery,
} from '../src/lib/orders/listener-reconciliation-core.ts';

test('reuses the vendor details captured when the order was submitted', () => {
  assert.deepEqual(
    resolveListenerStatusQuery({
      reconciliation: {
        buyerSkuCode: 'pln',
        customerNo: '32014588266',
        vendor: 'Digiflazz',
      },
      invoiceVendorCode: 'other-sku',
      destination: '32014588266',
    }),
    { vendor: 'Digiflazz', buyerSkuCode: 'pln', customerNo: '32014588266' },
  );
});

test('falls back to the invoice for orders without a reconciliation snapshot', () => {
  assert.deepEqual(
    resolveListenerStatusQuery({
      reconciliation: null,
      invoiceVendorCode: 'pln',
      destination: '12345678',
      serverZoneId: '2000',
    }),
    { vendor: 'Digiflazz', buyerSkuCode: 'pln', customerNo: '12345678.2000' },
  );
});

test('keeps the vendor of a TokoVoucher order', () => {
  const query = resolveListenerStatusQuery({
    reconciliation: { buyerSkuCode: 'tv1', customerNo: '0812', vendor: 'TokoVoucher' },
    destination: '0812',
  });
  assert.equal(query?.vendor, 'TokoVoucher');
});

test('refuses to query without a sku or a destination', () => {
  assert.equal(
    resolveListenerStatusQuery({ invoiceVendorCode: '', destination: '0812' }),
    null,
  );
  assert.equal(
    resolveListenerStatusQuery({ invoiceVendorCode: 'pln', destination: '   ' }),
    null,
  );
});

test('refunds a wallet order to the same wallet', () => {
  assert.equal(
    decideProviderRefundTarget({ paymentMethod: 'balance', userId: 'user-1' }),
    'wallet',
  );
});

test('credits a paid QRIS order of a registered buyer to their balance', () => {
  assert.equal(
    decideProviderRefundTarget({ paymentMethod: 'listener', userId: 'user-1' }),
    'wallet',
  );
});

test('parks a guest QRIS order for a manual bank transfer', () => {
  assert.equal(
    decideProviderRefundTarget({ paymentMethod: 'listener', userId: null }),
    'manual-bank',
  );
});
