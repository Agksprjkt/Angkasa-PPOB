import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import * as validation from '../src/lib/server/whatsapp-config.ts';
const source = await readFile(new URL('../src/app/api/admin/settings/route.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source.slice(source.indexOf('export async function PUT')), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
function fixture(values = {}) {
  let saved;
  const current = { ...values };
  const dependencies = {
    ...validation, getAuth: () => ({ api: { getSession: async () => ({ user: { id: 'admin', role: 'admin' } }) } }),
    NextResponse: { json: (body, init) => Response.json(body, init) },
    integrationSettingNames: ['whatsappProvider', 'whatsappBackupProvider', 'fonnteToken', 'gowaBaseUrl', 'gowaUsername', 'gowaPassword', 'gowaDeviceApiKey', 'gowaDeviceId', 'whatsappRevision'],
    isInternalIntegrationSetting: (name) => name === 'whatsappRevision',
    isIntegrationSettingName: (name) => ['whatsappProvider', 'whatsappBackupProvider', 'fonnteToken', 'gowaDeviceApiKey'].includes(name),
    isIntegrationSettingEnvironmentOverridden: () => false,
    getIntegrationConfig: async () => ({ values: current }),
    saveIntegrationSettings: async (_actor, updates, clear) => { saved = { updates, clear }; Object.assign(current, updates); for (const name of clear) delete current[name]; },
    getDigiflazzAutoSyncConfig: async () => ({}), resolveWebhookBaseUrl: () => '', snapshotResponse: (config) => config,
  };
  const exports = {}; new Function('exports', ...Object.keys(dependencies), compiled)(exports, ...Object.values(dependencies));
  return { put: (values, clear = []) => exports.PUT(new Request('http://localhost', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values, clear }) })), saved: () => saved, current };
}
test('unset primary/backup does not reject unrelated settings; empty selector clears backup', async () => {
  const f = fixture(); assert.equal((await f.put({ fonnteToken: 'token' })).status, 200);
  const withBackup = fixture({ whatsappProvider: 'fonnte', fonnteToken: 'token', whatsappBackupProvider: 'gowa' });
  assert.equal((await withBackup.put({ whatsappBackupProvider: '' })).status, 200);
  assert.ok(withBackup.saved().clear.includes('whatsappBackupProvider'));
  assert.equal(withBackup.current.whatsappBackupProvider, undefined);
});
test('primary switch retains credentials and previous primary; explicit backup clear wins', async () => {
  const values = { whatsappProvider: 'fonnte', fonnteToken: 'token', gowaBaseUrl: 'https://example.com', gowaUsername: 'api', gowaPassword: 'secret', gowaDeviceId: 'device' };
  const f = fixture(values); assert.equal((await f.put({ whatsappProvider: 'gowa' })).status, 200);
  assert.equal(f.saved().updates.whatsappBackupProvider, 'fonnte'); assert.equal(f.current.fonnteToken, 'token');
  const g = fixture(values); assert.equal((await g.put({ whatsappProvider: 'gowa', whatsappBackupProvider: '' })).status, 200);
  assert.equal(g.current.whatsappBackupProvider, undefined);
});
test('GOWA Device API key can configure provider without Basic credentials', async () => {
  const f = fixture({ whatsappProvider: 'fonnte', fonnteToken: 'token' });
  const response = await f.put({
    whatsappProvider: 'gowa',
    gowaBaseUrl: 'https://gowa.example.com',
    gowaDeviceApiKey: 'device-key',
    gowaDeviceId: 'device',
  });
  assert.equal(response.status, 200);
  assert.equal(f.saved().updates.gowaDeviceApiKey, 'device-key');
  assert.equal(f.current.whatsappBackupProvider, 'fonnte');
});
test('rejects duplicate providers, incomplete backup, unsafe fields and internal state writes', async () => {
  const f = fixture({ whatsappProvider: 'fonnte', fonnteToken: 'token' });
  for (const values of [{ whatsappBackupProvider: 'fonnte' }, { whatsappBackupProvider: 'gowa' }, { gowaUsername: 'a:b' }, { fonnteToken: 'token\r\ninjected' }, { whatsappRevision: 'reset' }]) {
    assert.equal((await f.put(values)).status, 400);
  }
  const keyedGowa = fixture({ whatsappProvider: 'gowa', gowaBaseUrl: 'https://gowa.example.com', gowaDeviceApiKey: 'valid-key', gowaDeviceId: 'device' });
  assert.equal((await keyedGowa.put({ gowaDeviceApiKey: 'invalid key' })).status, 400);
});

test('connection test endpoint requires admin and uses saved settings only', async () => {
  const source = await readFile(new URL('../src/app/api/admin/settings/whatsapp-test/route.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source.slice(source.indexOf('export async function POST')), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  let role = 'customer'; let calls = 0;
  const dependencies = {
    getAuth: () => ({ api: { getSession: async () => ({ user: { role } }) } }),
    NextResponse: { json: (body, init) => Response.json(body, init) },
    isWhatsAppProvider: validation.isWhatsAppProvider,
    getWhatsAppConfig: async () => ({ fonnteToken: 'saved-token' }),
    testWhatsAppConnection: async (provider, config) => { calls++; assert.equal(provider, 'fonnte'); assert.equal(config.fonnteToken, 'saved-token'); return { connected: null, scope: 'configuration' }; },
  };
  const exports = {}; new Function('exports', ...Object.keys(dependencies), compiled)(exports, ...Object.values(dependencies));
  const request = (body) => new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await exports.POST(request({ provider: 'fonnte' }))).status, 403); assert.equal(calls, 0);
  role = 'admin';
  assert.equal((await exports.POST(request({ provider: 'fonnte', fonnteToken: 'unsaved' }))).status, 400); assert.equal(calls, 0);
  const response = await exports.POST(request({ provider: 'fonnte' }));
  assert.equal(response.status, 200); assert.equal(calls, 1); assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { connected: null, scope: 'configuration' });
});
