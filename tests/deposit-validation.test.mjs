import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isValidDepositAmount,
  matchesListenerDepositPayment,
  parseDepositAmount,
} from '../src/lib/deposit-validation.ts';

test('accepts only safe integer deposit amounts within configured bounds', () => {
  assert.equal(isValidDepositAmount(1_000), true);
  assert.equal(isValidDepositAmount(100_000_000), true);
  assert.equal(isValidDepositAmount(999), false);
  assert.equal(isValidDepositAmount(1_000.1), false);
  assert.equal(isValidDepositAmount(Number.MAX_SAFE_INTEGER + 1), false);
});

test('parses valid numeric strings and rejects malformed values', () => {
  assert.equal(parseDepositAmount('1000'), 1_000);
  assert.equal(parseDepositAmount(''), null);
  assert.equal(parseDepositAmount('1e3'), 1_000);
  assert.equal(parseDepositAmount('1000.5'), null);
});

test('matches listener transfer payments against the locally reserved final amount', () => {
  const deposit = {
    providerReference: 'INV-1',
    listenerMethod: 'account',
    listenerEnvironment: 'production',
    paymentMethodId: 'account-1',
    amount: 20_000,
    payableAmount: 20_123,
  };
  const payment = {
    invoiceId: 'INV-1',
    method: 'account',
    environment: 'production',
    baseAmount: 20_000,
    amount: 20_123,
    uniqueCode: 123,
    account: { id: 'account-1' },
  };
  assert.equal(matchesListenerDepositPayment(deposit, payment), true);
  assert.equal(matchesListenerDepositPayment(deposit, { ...payment, amount: 20_124 }), false);
  assert.equal(matchesListenerDepositPayment(deposit, { ...payment, uniqueCode: 124 }), false);
});
