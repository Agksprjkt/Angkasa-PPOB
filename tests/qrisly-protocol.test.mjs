import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseQrislyExpiry,
  readQrislyCallbackPayload,
  readQrislyQrisId,
  resolveQrislyPayableAmount,
} from '../src/lib/qrisly-protocol.ts';

test('parses Qrisly WIB expiry without shifting the wall clock', () => {
  const expiry = parseQrislyExpiry('2026-11-22 22:23:49');
  assert.equal(expiry?.toISOString(), '2026-11-22T15:23:49.000Z');
  assert.equal(parseQrislyExpiry(''), null);
  assert.equal(parseQrislyExpiry(undefined), null);
  assert.equal(parseQrislyExpiry('bukan tanggal'), null);
});

test('takes the payable amount from Qrisly final_amount, not the requested amount', () => {
  // Qrisly appends a unique code, so final_amount is what the buyer must pay.
  assert.equal(resolveQrislyPayableAmount(5_996, 6_008, 5_996), 6_008);
  assert.equal(resolveQrislyPayableAmount(5_996, undefined, 5_996), 5_996);
  assert.equal(resolveQrislyPayableAmount(5_996, 5_000, undefined), null);
  assert.equal(resolveQrislyPayableAmount(5_996, 'abc', undefined), null);
});

test('a qris_id is accepted as the UUID from upload or the number from generate', () => {
  // The upload endpoint returns a UUID; generate-qris documents a number. Both
  // must survive, otherwise a successful upload is reported as a failure.
  assert.equal(readQrislyQrisId('9d6c9f9e-8c33-4f42-8b1f-0e6a3e2e7d10'), '9d6c9f9e-8c33-4f42-8b1f-0e6a3e2e7d10');
  assert.equal(readQrislyQrisId(18), '18');
  assert.equal(readQrislyQrisId(' 18 '), '18');
  assert.equal(readQrislyQrisId(''), null);
  assert.equal(readQrislyQrisId(null), null);
  assert.equal(readQrislyQrisId(0), null);
  assert.equal(readQrislyQrisId(1.5), null);
});

test('reads the documented Qrisly callback shape', () => {
  assert.deepEqual(
    readQrislyCallbackPayload({
      event: 'payment.success',
      timestamp: '2025-01-14T10:35:22Z',
      data: { qris_history_id: '8c5b8e8d-7b22-3e31-7a0e-0d5a2d1d6c09', status: 'paid' },
    }),
    {
      historyId: '8c5b8e8d-7b22-3e31-7a0e-0d5a2d1d6c09',
      eventId: '8c5b8e8d-7b22-3e31-7a0e-0d5a2d1d6c09:payment.success',
      eventType: 'payment.success',
    },
  );
  // A paid and an expired delivery for one QRIS are different events.
  assert.equal(
    readQrislyCallbackPayload({
      event: 'payment.expired',
      data: { qris_history_id: 'abc', status: 'expired' },
    })?.eventId,
    'abc:payment.expired',
  );
});

test('still accepts the earlier flat callback body', () => {
  assert.deepEqual(
    readQrislyCallbackPayload({ history_id: 1778, event_id: 'evt-1', event_type: 'payment' }),
    { historyId: '1778', eventId: 'evt-1', eventType: 'payment' },
  );
  assert.equal(readQrislyCallbackPayload({ data: { status: 'paid' } }), null);
  assert.equal(readQrislyCallbackPayload({}), null);
});
