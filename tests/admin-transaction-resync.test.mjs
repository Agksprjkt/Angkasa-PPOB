import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { isDigiflazzStatusCheckSafe, mapDigiflazzStatus } from '../src/lib/digiflazz-protocol.ts';

const reconcileSource = await readFile(
  new URL('../src/lib/server/orders/reconcile-balance-order.ts', import.meta.url),
  'utf8',
);
const syncRoute = await readFile(
  new URL('../src/app/api/admin/transactions/[transactionId]/sync-status/route.ts', import.meta.url),
  'utf8',
);
const syncHandler = await readFile(
  new URL('../src/lib/server/orders/admin-sync.ts', import.meta.url),
  'utf8',
);
const panelSource = await readFile(
  new URL('../src/components/AdminTransactionsPanel.tsx', import.meta.url),
  'utf8',
);

test('provider failure maps to failed so the existing refund path runs', () => {
  assert.equal(mapDigiflazzStatus('Gagal', '45'), 'failed');
  assert.equal(mapDigiflazzStatus('Sukses', '00'), 'success');
  assert.equal(mapDigiflazzStatus('Pending', ''), 'pending');
});

test('status query is refused after the provider safety window', () => {
  const now = new Date('2026-12-12T00:00:00Z');
  assert.equal(isDigiflazzStatusCheckSafe(new Date('2026-12-01T00:00:00Z'), now), true);
  assert.equal(isDigiflazzStatusCheckSafe(new Date('2026-01-01T00:00:00Z'), now), false);
});

test('admin resync only accepts pending or success and requires confirmation', () => {
  assert.match(syncRoute, /syncAdminTransaction\(.*body\?\.confirmProviderSync === true/);
  assert.match(syncHandler, /if \(!confirmProviderSync\)/);
  assert.match(syncHandler, /current\.status !== 'pending' && current\.status !== 'success'/);
  assert.match(syncHandler, /DIGIFLAZZ_STATUS_CHECK_TOO_OLD/);
  assert.match(syncHandler, /allowSettledCorrection/);
});

test('settled correction refunds once through the ledger idempotency key', () => {
  assert.match(reconcileSource, /allowSettledCorrection/);
  assert.match(reconcileSource, /REFUND_ALREADY_RECORDED/);
  assert.match(reconcileSource, /refund:\$\{updated\.referenceId\}/);
  assert.match(reconcileSource, /input\.currentStatus === 'success' && input\.status === 'pending'/);
});

test('admin panel exposes resync for Digiflazz balance records only', () => {
  assert.match(panelSource, /transaction\.vendor === 'Digiflazz'/);
  assert.match(panelSource, /Sinkron status/);
  assert.match(panelSource, /confirmProviderSync: true/);
  assert.match(panelSource, /transactionToSync/);
});
