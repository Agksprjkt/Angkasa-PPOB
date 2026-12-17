import assert from 'node:assert/strict';
import test from 'node:test';
import {
  groupActiveSessions,
  isDeviceLimitExceeded,
  isDeviceLimitedRole,
  MAX_ACTIVE_DEVICES,
} from '../src/lib/session-devices.ts';

function session(id, deviceId, createdAt, overrides = {}) {
  return {
    id,
    deviceId,
    ipAddress: `192.0.2.${id.length}`,
    userAgent: `browser-${id}`,
    createdAt: new Date(createdAt),
    expiresAt: new Date('2027-01-01T00:00:00Z'),
    ...overrides,
  };
}

test('groups sessions by browser identity and marks the current device', () => {
  const devices = groupActiveSessions([
    session('session-1', 'browser-a', '2026-01-01T00:00:00Z'),
    session('session-2', 'browser-a', '2026-01-02T00:00:00Z', {
      ipAddress: '192.0.2.2',
      userAgent: 'newer-browser',
    }),
    session('session-3', 'browser-b', '2026-01-03T00:00:00Z'),
  ], 'session-1');

  assert.equal(devices.length, 2);
  assert.equal(devices[0].id, 'device:browser-b');
  assert.equal(devices[1].id, 'device:browser-a');
  assert.equal(devices[1].sessionCount, 2);
  assert.deepEqual(devices[1].sessionIds, ['session-1', 'session-2']);
  assert.equal(devices[1].isCurrent, true);
  assert.equal(devices[1].userAgent, 'newer-browser');
});

test('counts legacy sessions separately until their sessions are removed', () => {
  const devices = groupActiveSessions([
    session('legacy-1', null, '2026-01-01T00:00:00Z'),
    session('legacy-2', null, '2026-01-02T00:00:00Z'),
  ], 'legacy-2');

  assert.equal(devices.length, 2);
  assert.equal(devices[0].id, 'session:legacy-2');
  assert.equal(devices[0].isCurrent, true);
  assert.equal(devices[1].id, 'session:legacy-1');
});

test('exceeds the configured limit only when there are more than three devices', () => {
  assert.equal(MAX_ACTIVE_DEVICES, 3);
  assert.equal(isDeviceLimitExceeded(3), false);
  assert.equal(isDeviceLimitExceeded(4), true);
});

test('limits customer and agent roles but leaves admins and unknown roles out', () => {
  assert.equal(isDeviceLimitedRole('user'), true);
  assert.equal(isDeviceLimitedRole('agent'), true);
  assert.equal(isDeviceLimitedRole('admin'), false);
  assert.equal(isDeviceLimitedRole(null), false);
});
