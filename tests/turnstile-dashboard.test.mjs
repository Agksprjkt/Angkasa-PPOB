import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseSystemConfig, resolveTurnstileKeys } from '../src/lib/system-config-core.ts';
import { decryptIntegrationSetting, encryptIntegrationSetting } from '../src/lib/server/integration-settings-crypto.ts';

const storeSource = await readFile(new URL('../src/lib/server/system-config-store.ts', import.meta.url), 'utf8');
const adminRoute = await readFile(new URL('../src/app/api/admin/system-settings/route.ts', import.meta.url), 'utf8');
const authCard = await readFile(new URL('../src/components/system-settings/AuthProvidersCard.tsx', import.meta.url), 'utf8');
const adminPanel = await readFile(new URL('../src/components/SystemSettingsPanel.tsx', import.meta.url), 'utf8');
const systemConfig = await readFile(new URL('../src/lib/server/system-config.ts', import.meta.url), 'utf8');

const secretField = 'auth.turnstileSecretKey';

test('Turnstile config defaults empty and plugin keys require complete pair', () => {
  const config = parseSystemConfig({});
  assert.equal(config.auth.turnstileSiteKey, '');
  assert.equal(config.auth.turnstileSecretKey, '');
  assert.deepEqual(resolveTurnstileKeys('site', ''), { enabled: false, siteKey: '', secretKey: '' });
  assert.deepEqual(resolveTurnstileKeys('', 'secret'), { enabled: false, siteKey: '', secretKey: '' });
  assert.deepEqual(resolveTurnstileKeys(' site ', ' secret '), {
    enabled: true,
    siteKey: 'site',
    secretKey: 'secret',
  });
});

test('a complete dashboard key pair enables Turnstile', () => {
  assert.deepEqual(resolveTurnstileKeys('dashboard-site', 'dashboard-secret'), {
    enabled: true, siteKey: 'dashboard-site', secretKey: 'dashboard-secret',
  });
  assert.deepEqual(resolveTurnstileKeys('dashboard-site', ''), {
    enabled: false, siteKey: '', secretKey: '',
  });
});

test('Turnstile secret uses encrypted system config secret field', () => {
  assert.ok(storeSource.includes(`'${secretField}'`));
  const previousSecret = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = 'turnstile-dashboard-test-secret';
  try {
    const encrypted = encryptIntegrationSetting(secretField, 'never-return-this-secret');
    assert.notEqual(encrypted, 'never-return-this-secret');
    assert.equal(decryptIntegrationSetting(secretField, encrypted), 'never-return-this-secret');
    assert.throws(() => decryptIntegrationSetting('auth.google.clientSecret', encrypted));
  } finally {
    if (previousSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previousSecret;
  }
});

test('Admin settings redact Turnstile secret and support explicit clear', () => {
  assert.ok(adminRoute.includes(`'${secretField}'`));
  assert.match(adminRoute, /turnstileSecretKey: Boolean\(config\.auth\.turnstileSecretKey\)/);
  assert.match(adminRoute, /clearSecrets/);
  assert.match(adminRoute, /process\.env\.TURNSTILE_SECRET_KEY/);
  assert.match(adminRoute, /INVALID_TURNSTILE_CONFIG/);
  assert.match(adminPanel, /clearSecrets/);
  assert.match(adminPanel, /auth\.turnstileSecretKey/);
});

test('Admin UI reports inactive state and never displays stored secret', () => {
  assert.match(authCard, /Belum lengkap · tidak aktif/);
  assert.match(authCard, /Secret tersimpan terenkripsi/);
  assert.match(authCard, /type="password"/);
  assert.match(authCard, /snapshot\.sources\.turnstileSecretKey === 'environment'/);
  assert.match(systemConfig, /resolveTurnstileKeys\(auth\.turnstileSiteKey, auth\.turnstileSecretKey\)/);
});
