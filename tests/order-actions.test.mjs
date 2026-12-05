import assert from 'node:assert/strict';
import test from 'node:test';
import { canManageUnpaidOrder } from '../src/lib/order-actions.ts';

test('allows cancel only for an unpaid, unprocessed invoice', () => {
  assert.equal(canManageUnpaidOrder({ paymentStatus: 'unpaid', transactionStatus: 'pending' }), true);
});

test('refuses once the payment settled', () => {
  assert.equal(canManageUnpaidOrder({ paymentStatus: 'paid', transactionStatus: 'pending' }), false);
  assert.equal(canManageUnpaidOrder({ paymentStatus: 'paid', transactionStatus: 'processing' }), false);
});

test('refuses an invoice that already reached a final order state', () => {
  assert.equal(canManageUnpaidOrder({ paymentStatus: 'unpaid', transactionStatus: 'success' }), false);
  assert.equal(canManageUnpaidOrder({ paymentStatus: 'unpaid', transactionStatus: 'failed' }), false);
});

test('refuses an already retired or reviewed invoice', () => {
  assert.equal(canManageUnpaidOrder({ paymentStatus: 'expired', transactionStatus: 'pending' }), false);
  assert.equal(canManageUnpaidOrder({ paymentStatus: 'review', transactionStatus: 'failed' }), false);
});
