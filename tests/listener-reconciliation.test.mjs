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

// Execute production settlement with an isolated in-memory database; no gateway calls.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function loadPaymentModule(path, dependencies) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (id) => id in dependencies ? dependencies[id] : require(id));
  return exports;
}
const schema = loadPaymentModule('../src/lib/server/db/schema.sqlite.ts', {
  '@/lib/store-branding': { DEFAULT_STORE_NAME: 'Test' },
});
async function paymentFixture(overrides = {}, paymentOverrides = {}) {
  const client = createClient({ url: ':memory:' });
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: 'drizzle' });
  await db.insert(schema.users).values({ id: 'buyer', name: 'Buyer', email: 'buyer@example.invalid', role: overrides.role ?? 'user', balance: 0, createdAt: new Date(), updatedAt: new Date() });
  await db.insert(schema.products).values({ id: 'product', name: 'Test', vendorCode: 'sku', category: 'pulsa', operator: 'Test', basePrice: 8000, sellPriceUser: 10000, sellPriceAgent: 9000, vendor: 'Digiflazz' });
  const invoiceOverrides = { ...overrides };
  delete invoiceOverrides.role;
  const invoice = { id: 'invoice', invoiceNumber: 'INV-TEST', userId: 'buyer', customerPhone: '+628123456789', productId: 'product', vendorCode: 'sku', productName: 'Test', category: 'pulsa', operator: 'Test', destination: '08123456789', productPrice: 10000, basePrice: 8000, adminFee: 0, totalPay: 10000, payableAmount: 10123, paymentMethod: 'listener', listenerMethod: 'qris', listenerEnvironment: 'production', providerReference: 'invoice', expiresAt: new Date(Date.now()+60000), ...invoiceOverrides };
  await db.insert(schema.invoices).values(invoice);
  const payment = { invoiceId: 'invoice', environment: invoice.listenerEnvironment, method: 'qris', baseAmount: invoice.totalPay, amount: invoice.payableAmount, uniqueCode: invoice.payableAmount - invoice.totalPay, status: 'PAID', ...paymentOverrides };
  const common = { 'server-only': {}, '@/lib/server/db/client': { getDatabase: () => db }, '@/lib/server/db/schema': schema };
  const wallet = loadPaymentModule('../src/lib/server/wallet.ts', common);
  const noOp = async () => {};
  const status = loadPaymentModule('../src/lib/server/orders/apply-digiflazz-status.ts', {
    ...common, '@/lib/server/wallet': wallet,
    '@/lib/server/flash-sales': { settleFlashSaleForTransaction: noOp },
    '@/lib/server/vouchers': { settleVoucherForTransaction: noOp },
    '@/lib/digiflazz-protocol': { mapDigiflazzStatus: (value) => value },
    '@/lib/orders/listener-reconciliation-core': { decideProviderRefundTarget },
    '@/lib/server/product-health': { recordProductOutcome: noOp },
    '@/lib/server/whatsapp': {}, '@/lib/server/web-push': { sendOrderStatusPush: noOp },
  });
  const orders = loadPaymentModule('../src/lib/server/listener-orders.ts', {
    ...common, '@/lib/server/wallet': wallet,
    '@/lib/digiflazz': { createDigiflazzTransaction: async () => ({ refId: 'unused' }) },
    '@/lib/digiflazz-protocol': { buildDigiflazzCustomerNo: () => ({ customerNo: 'test' }), readDigiflazzTransactionResponse: () => null },
    '@/lib/server/integration-settings': { getListenerConfig: async () => ({}), getDigiflazzConfig: async () => ({ username: 'test', apiKey: 'test', mode: 'sandbox' }) },
    '@/lib/server/listener-payment': { checkListenerPayment: async () => payment },
    '@/lib/server/orders/reconcile-listener-order': { reconcileListenerOrder: noOp },
    '@/lib/server/orders/apply-digiflazz-status': status,
    '@/lib/order-codes': { createOrderCode: () => randomUUID() },
    '@/lib/server/flash-sales': { expireFlashSaleReservationForInvoice: noOp, settleFlashSaleReservation: noOp },
    '@/lib/server/vouchers': { expireVoucherForInvoice: noOp, settleVoucherUsage: noOp },
  });
  return { db, client, orders, status, async balance() { return (await db.select().from(schema.users))[0].balance; } };
}

test('PAID credits unique code once before product success and refunds discounted total without double credit', async () => {
  const f = await paymentFixture({ productPrice: 9000, totalPay: 9500, adminFee: 500, discountAmount: 1000, payableAmount: 9623 });
  try {
    await f.orders.refreshListenerOrder('invoice');
    assert.equal(await f.balance(), 123);
    await f.orders.refreshListenerOrder('invoice');
    assert.equal(await f.balance(), 123);
    const [transaction] = await f.db.select().from(schema.transactions);
    assert.equal(transaction.amount, 9500);
    await f.status.applyDigiflazzTransactionStatus(transaction.id, { status: 'failed', rc: 'failed', message: 'failed' });
    await f.status.applyDigiflazzTransactionStatus(transaction.id, { status: 'failed', rc: 'failed', message: 'failed' });
    assert.equal(await f.balance(), 9623);
  } finally { f.client.close(); }
});

test('sandbox, mismatch, pending, expired, old paid and Member invoices never earn customer code credit', async () => {
  for (const [invoice, payment] of [
    [{ listenerEnvironment: 'sandbox' }, {}], [{}, { amount: 10124 }],
    [{}, { status: 'PENDING' }], [{}, { status: 'EXPIRED' }],
    [{ paymentStatus: 'paid' }, {}], [{ role: 'agent' }, {}],
    [{}, { environment: 'sandbox' }], [{}, { uniqueCode: 124 }],
  ]) {
    const f = await paymentFixture(invoice, payment);
    try {
      await f.orders.refreshListenerOrder('invoice');
      assert.equal(await f.balance(), 0);
      if (invoice.listenerEnvironment === 'sandbox') {
        const [transaction] = await f.db.select().from(schema.transactions);
        await f.status.applyDigiflazzTransactionStatus(transaction.id, { status: 'failed', rc: 'failed', message: 'failed' });
        assert.equal(await f.balance(), 0);
      }
    } finally { f.client.close(); }
  }
});

test('ledger failure rolls invoice and wallet back together', async () => {
  const f = await paymentFixture();
  try {
    await f.db.insert(schema.balanceLedger).values({ id: 'existing', idempotencyKey: 'listener-unique-credit:invoice', userId: 'buyer', type: 'credit', amount: 1, balanceBefore: 0, balanceAfter: 1, reference: 'invoice', note: 'collision' });
    await assert.rejects(f.orders.refreshListenerOrder('invoice'));
    assert.equal(await f.balance(), 0);
    assert.equal((await f.db.select().from(schema.invoices))[0].paymentStatus, 'unpaid');
    assert.equal((await f.db.select().from(schema.transactions)).length, 0);
  } finally { f.client.close(); }
});

test('concurrent confirmation attempts leave one invoice credit and one product transaction', async () => {
  const f = await paymentFixture();
  try {
    const results = await Promise.allSettled(Array.from({ length: 3 }, () => f.orders.refreshListenerOrder('invoice')));
    assert.ok(results.some((result) => result.status === 'fulfilled'));
    await f.orders.refreshListenerOrder('invoice');
    assert.equal(await f.balance(), 123);
    assert.equal((await f.db.select().from(schema.balanceLedger)).length, 1);
    assert.equal((await f.db.select().from(schema.transactions)).length, 1);
  } finally { f.client.close(); }
});

test('manual deposit approval credits full reserved total once; automatic deposits cannot bypass provider', async () => {
  const f = await paymentFixture();
  try {
    const common = { 'server-only': {}, '@/lib/server/db/client': { getDatabase: () => f.db }, '@/lib/server/db/schema': schema };
    const wallet = loadPaymentModule('../src/lib/server/wallet.ts', common);
    const route = loadPaymentModule('../src/app/api/admin/deposits/route.ts', {
      ...common, '@/lib/server/wallet': wallet,
      '@/lib/server/auth': { getAuth: () => ({ api: { getSession: async () => ({ user: { id: 'buyer', role: 'admin' } }) } }) },
      '@/lib/server/authorization': {}, 'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
    });
    for (const type of ['manual', 'listener']) {
      await f.db.insert(schema.deposits).values({ id: type, idempotencyKey: type, userId: 'buyer', amount: 10000, payableAmount: 10123, type, proofUrl: '', listenerEnvironment: 'production' });
      const request = { headers: {}, json: async () => ({ id: type, action: 'approve' }) };
      const result = await route.PATCH(request);
      assert.equal(result.status, type === 'manual' ? 200 : 409);
      await route.PATCH(request);
      assert.equal(await f.balance(), 10123);
    }
  } finally { f.client.close(); }
});

test('automatic deposit production confirmation credits provider total once; sandbox never credits', async () => {
  for (const environment of ['production', 'sandbox']) {
    const f = await paymentFixture();
    try {
      await f.db.insert(schema.deposits).values({ id: 'deposit', idempotencyKey: 'deposit', userId: 'buyer', amount: 10000, payableAmount: 10123, type: 'listener', proofUrl: '', listenerEnvironment: environment, listenerMethod: 'qris', providerReference: 'deposit', expiresAt: new Date(Date.now() + 60000) });
      const common = { 'server-only': {}, '@/lib/server/db/client': { getDatabase: () => f.db }, '@/lib/server/db/schema': schema };
      const wallet = loadPaymentModule('../src/lib/server/wallet.ts', common);
      const validation = loadPaymentModule('../src/lib/deposit-validation.ts', {});
      const deposits = loadPaymentModule('../src/lib/server/listener-deposits.ts', {
        ...common, '@/lib/server/wallet': wallet, '@/lib/deposit-validation': validation,
        '@/lib/server/integration-settings': { getListenerConfig: async () => ({ environment }) },
        '../qris-policy': { QRIS_DEPOSIT_MAX_AMOUNT: Number.MAX_SAFE_INTEGER },
        '@/lib/server/listener-payment': { checkListenerPayment: async () => ({ invoiceId: 'deposit', environment, method: 'qris', amount: 10123, baseAmount: 10000, uniqueCode: 123, status: 'PAID', expiresAt: new Date(Date.now() + 60000).toISOString() }) },
      });
      await deposits.refreshListenerDeposit('deposit', true);
      await deposits.refreshListenerDeposit('deposit', true);
      assert.equal(await f.balance(), environment === 'production' ? 10123 : 0);
    } finally { f.client.close(); }
  }
});

test('automatic create endpoint rejects guests and Member before gateway or invoice writes', async () => {
  for (const role of [null, 'agent']) {
    const policy = loadPaymentModule('../src/lib/listener-order-options.ts', {});
    const route = loadPaymentModule('../src/app/api/orders/listener/route.ts', {
      'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
      '@/lib/account-verification': {}, '@/lib/server/auth': { getAuth: () => ({ api: { getSession: async () => role ? { user: { id: 'buyer', role } } : null } }) },
      '@/lib/server/db/client': { getDatabase: () => { throw new Error('must not reach database'); } },
      '@/lib/server/integration-settings': {}, '@/lib/server/listener-payment': {},
      '@/lib/listener-order-options': policy, '@/lib/qris-policy': { QRIS_ORDER_MAX_AMOUNT: Number.MAX_SAFE_INTEGER }, '@/lib/phone': {}, '@/lib/server/db/schema': schema,
      '@/lib/order-codes': {}, '@/lib/order-input-validation': {}, '@/lib/vendor-registry': {},
      '@/lib/server/operational-hours-config': {}, '@/lib/server/flash-sales': {},
      '@/lib/server/rate-limit': { consumeRateLimit: async () => true, clientAddress: () => 'test' },
      '@/lib/server/redis': {}, '@/lib/server/vouchers': {},
    });
    const request = { headers: new Headers({ 'Idempotency-Key': randomUUID() }), json: async () => ({ productId: 'product', destination: '08123456789', paymentMethod: 'qris' }) };
    const result = await route.POST(request);
    assert.equal(result.status, role ? 403 : 401);
    assert.equal(result.body.error, role ? 'BALANCE_PAYMENT_REQUIRED' : 'UNAUTHORIZED');
  }
});
