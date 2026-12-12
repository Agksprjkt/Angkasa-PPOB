import assert from 'node:assert/strict';
import test from 'node:test';
import { getPaginationTokens } from '../src/lib/pagination.ts';

test('pagination tokens show every page when there are at most seven', () => {
  assert.deepEqual(getPaginationTokens(3, 7), [1, 2, 3, 4, 5, 6, 7]);
});

test('pagination tokens keep the first pages and elide the distant end', () => {
  assert.deepEqual(getPaginationTokens(2, 12), [1, 2, 3, 4, 5, 'ellipsis-end', 12]);
});

test('pagination tokens show the current page and neighbors between ellipses', () => {
  assert.deepEqual(
    getPaginationTokens(6, 12),
    [1, 'ellipsis-start', 5, 6, 7, 'ellipsis-end', 12],
  );
});

test('pagination tokens keep the last pages and clamp an out-of-range current page', () => {
  assert.deepEqual(
    getPaginationTokens(20, 12),
    [1, 'ellipsis-start', 8, 9, 10, 11, 12],
  );
});
