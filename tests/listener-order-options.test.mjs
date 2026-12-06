import assert from 'node:assert/strict';
import test from 'node:test';

import {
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
    buildListenerOrderOptions({ gatewayActive: false, config, accounts: [account] }),
    unavailableListenerOrderOptions,
  );
});

test('a disabled or incomplete config offers nothing', () => {
  assert.equal(
    buildListenerOrderOptions({ gatewayActive: true, config: null, accounts: [account] }).available,
    false,
  );
  assert.equal(
    buildListenerOrderOptions({ gatewayActive: true, config: { ...config, enabled: false }, accounts: [] }).available,
    false,
  );
  assert.equal(
    buildListenerOrderOptions({ gatewayActive: true, config: { ...config, apiKey: '' }, accounts: [] }).available,
    false,
  );
});

test('a non-numeric QRIS id hides QRIS but keeps accounts', () => {
  const options = buildListenerOrderOptions({
    gatewayActive: true,
    config: { ...config, qrisId: '' },
    accounts: [account],
  });
  assert.equal(options.qrisAvailable, false);
  assert.equal(options.available, true);
  assert.deepEqual(options.accounts, [account]);
});

test('no automatic method means unavailable', () => {
  const options = buildListenerOrderOptions({
    gatewayActive: true,
    config: { ...config, qrisId: '' },
    accounts: [],
  });
  assert.equal(options.available, false);
});

test('QRIS alone is enough and the guest flag is passed through', () => {
  const options = buildListenerOrderOptions({ gatewayActive: true, config, accounts: [] });
  assert.equal(options.available, true);
  assert.equal(options.qrisAvailable, true);
  assert.equal(options.allowGuestOrders, true);
});
