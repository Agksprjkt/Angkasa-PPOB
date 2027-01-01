import assert from 'node:assert/strict';
import test from 'node:test';
import {
  QRIS_DEPOSIT_MAX_AMOUNT,
  QRIS_ORDER_MAX_AMOUNT,
  exceedsQrisDepositLimit,
  exceedsQrisOrderLimit,
} from '../src/lib/qris-policy.ts';

test('QRIS order cap applies to the base amount boundary', () => {
  assert.equal(exceedsQrisOrderLimit(QRIS_ORDER_MAX_AMOUNT), false);
  assert.equal(exceedsQrisOrderLimit(QRIS_ORDER_MAX_AMOUNT + 1), true);
});

test('AutoMutasi QRIS deposit cap applies to the base amount boundary', () => {
  assert.equal(exceedsQrisDepositLimit(QRIS_DEPOSIT_MAX_AMOUNT), false);
  assert.equal(exceedsQrisDepositLimit(QRIS_DEPOSIT_MAX_AMOUNT + 1), true);
});
