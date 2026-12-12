import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFlashSaleProductIds } from '../src/lib/flash-sale-batch.ts';

function parseBatchPayload(payload) {
  if (typeof payload !== 'object' || payload === null) return null;
  const ids = parseFlashSaleProductIds(payload.productIds);
  if (!ids) return null;
  return ids.map((productId) => ({
    productId,
    title: payload.title,
    startsAt: payload.startsAt,
    endsAt: payload.endsAt,
    quotaLimit: payload.quotaLimit,
    status: payload.status,
  }));
}

test('batch payload creates one offer per unique nonempty product ID', () => {
  assert.deepEqual(
    parseBatchPayload({ productIds: ['a', ' b ', 'a', '', 4], title: 'Flash', startsAt: 'start', endsAt: 'end', quotaLimit: null, status: 'active' }),
    [
      { productId: 'a', title: 'Flash', startsAt: 'start', endsAt: 'end', quotaLimit: null, status: 'active' },
      { productId: 'b', title: 'Flash', startsAt: 'start', endsAt: 'end', quotaLimit: null, status: 'active' },
    ],
  );
});

test('batch payload rejects empty and oversized product selections', () => {
  assert.equal(parseBatchPayload({ productIds: [' ', null] }), null);
  assert.equal(parseBatchPayload({ productIds: Array.from({ length: 101 }, (_, index) => String(index)) }), null);
});
