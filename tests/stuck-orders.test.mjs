import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decideStuckOrderAction,
  describeStuckOrderOutcome,
  stuckOrderAgeMs,
  stuckOrderAttemptLimit,
} from '../src/lib/orders/stuck-order-core.ts';

const oldEnough = stuckOrderAgeMs + 1;
const attemptsEnough = stuckOrderAttemptLimit;

test('waits while the provider has not been tried enough times', () => {
  assert.equal(
    decideStuckOrderAction({
      paymentMethod: 'balance',
      hasOwner: true,
      ageMs: oldEnough,
      attempts: attemptsEnough - 1,
    }),
    'wait',
  );
});

test('waits while the order is still young even with many attempts', () => {
  assert.equal(
    decideStuckOrderAction({
      paymentMethod: 'listener',
      hasOwner: true,
      ageMs: stuckOrderAgeMs - 1,
      attempts: attemptsEnough + 10,
    }),
    'wait',
  );
});

test('refunds a wallet order that has an owner', () => {
  assert.equal(
    decideStuckOrderAction({
      paymentMethod: 'balance',
      hasOwner: true,
      ageMs: oldEnough,
      attempts: attemptsEnough,
    }),
    'refund-balance',
  );
});

test('credits the balance of a registered automatic-payment buyer', () => {
  assert.equal(
    decideStuckOrderAction({
      paymentMethod: 'listener',
      hasOwner: true,
      ageMs: oldEnough,
      attempts: attemptsEnough,
    }),
    'credit-balance',
  );
});

test('parks anonymous orders for manual review because there is no wallet', () => {
  for (const paymentMethod of ['listener', 'balance', 'transfer']) {
    assert.equal(
      decideStuckOrderAction({
        paymentMethod,
        hasOwner: false,
        ageMs: oldEnough,
        attempts: attemptsEnough,
      }),
      'manual-review',
    );
  }
});

test('the age and attempt thresholds are both required', () => {
  assert.equal(stuckOrderAgeMs, 30 * 60_000);
  assert.equal(stuckOrderAttemptLimit, 5);
});

test('describes each outcome for the vendor response column', () => {
  assert.equal(describeStuckOrderOutcome('refund-balance').code, 'STUCK_TIMEOUT');
  assert.equal(describeStuckOrderOutcome('credit-balance').code, 'STUCK_TIMEOUT');
  assert.equal(describeStuckOrderOutcome('manual-review').code, 'STUCK_TIMEOUT');
  assert.equal(describeStuckOrderOutcome('wait').code, 'PENDING');
  assert.match(describeStuckOrderOutcome('manual-review').note, /manual/);
});
