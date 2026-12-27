import assert from 'node:assert/strict';
import test from 'node:test';

import {
  automaticOrderPolicyError,
  buildListenerOrderOptions,
  unavailableListenerOrderOptions,
} from '../src/lib/listener-order-options.ts';

const account = { id: 'acc-1', name: 'Budi', bank: 'BCA', accountNumberMasked: '****1234' };
const config = {
  enabled: true,
  origin: 'https://listener.example.com',
  apiKey: 'qpk_live_' + 'a'.repeat(64),
  qrisId: '1234',
  allowGuestOrders: true,
};

test('an inactive gateway offers nothing', () => {
  assert.deepEqual(
    buildListenerOrderOptions({ role: 'user', gatewayActive: false, config, accounts: [account] }),
    unavailableListenerOrderOptions,
  );
});

test('a disabled or incomplete config offers nothing', () => {
  assert.equal(
    buildListenerOrderOptions({ role: 'user', gatewayActive: true, config: null, accounts: [account] }).available,
    false,
  );
  assert.equal(
    buildListenerOrderOptions({ role: 'user', gatewayActive: true, config: { ...config, enabled: false }, accounts: [] }).available,
    false,
  );
  assert.equal(
    buildListenerOrderOptions({ role: 'user', gatewayActive: true, config: { ...config, apiKey: '' }, accounts: [] }).available,
    false,
  );
});

test('a non-numeric QRIS id hides QRIS but keeps accounts', () => {
  const options = buildListenerOrderOptions({
    role: 'user', gatewayActive: true,
    config: { ...config, qrisId: '' },
    accounts: [account],
  });
  assert.equal(options.qrisAvailable, false);
  assert.equal(options.available, true);
  assert.deepEqual(options.accounts, [account]);
});

test('no automatic method means unavailable', () => {
  const options = buildListenerOrderOptions({
    role: 'user', gatewayActive: true,
    config: { ...config, qrisId: '' },
    accounts: [],
  });
  assert.equal(options.available, false);
});

test('QRIS requires login despite legacy guest config', () => {
  const options = buildListenerOrderOptions({ role: 'user', gatewayActive: true, config, accounts: [] });
  assert.equal(options.available, true);
  assert.equal(options.qrisAvailable, true);
  assert.equal(options.allowGuestOrders, false);
});

test('Member and guests cannot create automatic orders; customer/admin retain access', () => {
  for (const role of [undefined, null, 'agent']) {
    assert.ok(automaticOrderPolicyError(role));
    assert.deepEqual(buildListenerOrderOptions({ role, gatewayActive: true, config, accounts: [account] }), unavailableListenerOrderOptions);
  }
  for (const role of ['user', 'admin']) assert.equal(automaticOrderPolicyError(role), null);
});
