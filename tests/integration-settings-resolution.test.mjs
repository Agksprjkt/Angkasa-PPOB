import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveIntegrationSetting } from '../src/lib/server/integration-settings-resolver.ts';
import { encryptIntegrationSetting, decryptIntegrationSetting } from '../src/lib/server/integration-settings-crypto.ts';

test('environment settings override dashboard values', () => {
  assert.deepEqual(
    resolveIntegrationSetting(' env-value ', 'dashboard-value'),
    { value: 'env-value', source: 'environment' },
  );
});

test('dashboard settings are used when the environment is empty', () => {
  assert.deepEqual(
    resolveIntegrationSetting('  ', 'dashboard-value'),
    { value: 'dashboard-value', source: 'dashboard' },
  );
});

test('unconfigured settings are explicitly unset', () => {
  assert.deepEqual(
    resolveIntegrationSetting(undefined, undefined),
    { value: undefined, source: 'unset' },
  );
});

test('dashboard VAPID private key round-trips encrypted and ciphertext does not reveal it', () => {
  process.env.BETTER_AUTH_SECRET = 'test-secret-for-integration-setting-encryption';
  const privateKey = 'test-vapid-private-key-that-must-not-appear';
  const encrypted = encryptIntegrationSetting('vapidPrivateKey', privateKey);
  assert.notEqual(encrypted, privateKey);
  assert.equal(encrypted.includes(privateKey), false);
  assert.equal(decryptIntegrationSetting('vapidPrivateKey', encrypted), privateKey);
  assert.throws(() => decryptIntegrationSetting('vapidPublicKey', encrypted));
});
