import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clampToSyncWindow,
  defaultOperationalHours,
  formatWibTime,
  isOrderCutoffActive,
  isSyncAllowed,
  nextOrderCutoffEndAt,
  nextSyncWindowOpenAt,
  parseOperationalHours,
} from '../src/lib/operational-hours.ts';

// Jakarta is UTC+7, so 16:00Z is 23:00 WIB and 22:00Z is 05:00 WIB.
const wib = (iso) => new Date(iso);

test('the sync window is open between 05:00 and 22:00 WIB', () => {
  const config = defaultOperationalHours;
  assert.equal(isSyncAllowed(wib('2026-12-10T22:00:00Z'), config), true, '05:00 start is inclusive');
  assert.equal(isSyncAllowed(wib('2026-12-10T14:59:00Z'), config), true, '21:59 is inside');
  assert.equal(isSyncAllowed(wib('2026-12-10T15:00:00Z'), config), false, '22:00 end is exclusive');
  assert.equal(isSyncAllowed(wib('2026-12-10T16:00:00Z'), config), false, '23:00 is outside');
  assert.equal(isSyncAllowed(wib('2026-12-09T21:59:00Z'), config), false, '04:59 is outside');
});

test('a disabled sync window means no restriction, not never', () => {
  const config = {
    ...defaultOperationalHours,
    syncWindow: { ...defaultOperationalHours.syncWindow, enabled: false },
  };
  assert.equal(isSyncAllowed(wib('2026-12-10T16:00:00Z'), config), true);
});

test('the order cutoff wraps past midnight', () => {
  const config = defaultOperationalHours;
  assert.equal(isOrderCutoffActive(wib('2026-12-10T15:59:00Z'), config), false, '22:59 is open');
  assert.equal(isOrderCutoffActive(wib('2026-12-10T16:00:00Z'), config), true, '23:00 starts');
  assert.equal(isOrderCutoffActive(wib('2026-12-10T18:59:00Z'), config), true, '01:59 is inside');
  assert.equal(isOrderCutoffActive(wib('2026-12-10T19:00:00Z'), config), false, '02:00 is exclusive');
  assert.equal(isOrderCutoffActive(wib('2026-12-10T12:00:00Z'), config), false, '19:00 is open');
});

test('a disabled cutoff means no cutoff', () => {
  const config = {
    ...defaultOperationalHours,
    orderCutoff: { ...defaultOperationalHours.orderCutoff, enabled: false },
  };
  assert.equal(isOrderCutoffActive(wib('2026-12-10T17:00:00Z'), config), false);
});

test('the next sync window opening is 05:00 WIB on the same or next day', () => {
  const config = defaultOperationalHours;
  assert.equal(
    nextSyncWindowOpenAt(wib('2026-12-10T16:00:00Z'), config).toISOString(),
    '2026-12-10T22:00:00.000Z',
    '23:00 waits for the same-day 05:00',
  );
  assert.equal(
    nextSyncWindowOpenAt(wib('2026-12-09T22:30:00Z'), config).toISOString(),
    '2026-12-10T22:00:00.000Z',
    '05:01 waits for the next day',
  );
});

test('the cutoff resume time is the next 02:00 WIB', () => {
  const config = defaultOperationalHours;
  assert.equal(
    nextOrderCutoffEndAt(wib('2026-12-10T17:00:00Z'), config).toISOString(),
    '2026-12-10T19:00:00.000Z',
  );
});

test('a schedule landing outside the window moves to the window opening', () => {
  const config = defaultOperationalHours;
  const inside = wib('2026-12-10T12:00:00Z');
  assert.equal(clampToSyncWindow(inside, config).toISOString(), inside.toISOString());
  assert.equal(
    clampToSyncWindow(wib('2026-12-10T15:30:00Z'), config).toISOString(),
    '2026-12-10T22:00:00.000Z',
    'a 22:30 due time waits for 05:00',
  );
});

test('the resume hour is formatted in the configured time zone', () => {
  assert.equal(formatWibTime(wib('2026-12-10T19:00:00Z')), '02:00');
  assert.equal(formatWibTime(wib('2026-12-10T19:00:00Z'), 'Asia/Makassar'), '03:00');
  assert.equal(formatWibTime(wib('2026-12-10T19:00:00Z'), 'Asia/Jayapura'), '04:00');
});

test('operational windows use selected timezone and old config defaults to Jakarta', () => {
  const config = {
    ...defaultOperationalHours,
    timezone: 'Asia/Makassar',
  };
  assert.equal(isOrderCutoffActive(wib('2026-12-10T15:00:00Z'), config), true, '23:00 WITA is in cutoff');
  assert.equal(parseOperationalHours({}).timezone, 'Asia/Jakarta');
  assert.equal(parseOperationalHours({ timezone: 'invalid/zone' }).timezone, 'Asia/Jakarta');
});

test('hours are validated and fall back to the defaults', () => {
  assert.deepEqual(parseOperationalHours(null), defaultOperationalHours);
  assert.deepEqual(
    parseOperationalHours({ syncWindow: { startHour: 24 } }).syncWindow,
    defaultOperationalHours.syncWindow,
    'an out-of-range hour falls back rather than clamping',
  );
  assert.deepEqual(
    parseOperationalHours({ syncWindow: { startHour: 6, endHour: 6 } }).syncWindow,
    defaultOperationalHours.syncWindow,
    'an empty window is rejected',
  );
  assert.deepEqual(
    parseOperationalHours({ orderCutoff: { enabled: false, startHour: 1, endHour: 4 } }).orderCutoff,
    { enabled: false, startHour: 1, endHour: 4 },
  );
});
