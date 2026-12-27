import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import * as orm from 'drizzle-orm';
import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { encryptIntegrationSetting, decryptIntegrationSetting } from '../src/lib/server/integration-settings-crypto.ts';
process.env.BETTER_AUTH_SECRET = 'local-test-only-not-a-production-secret';
const source = await readFile(new URL('../src/lib/server/whatsapp-failover.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const table = pgTable('integration_settings', { name: text('name').primaryKey(), encryptedValue: text('encryptedValue').notNull(), updatedAt: timestamp('updatedAt') });
async function fixture() {
  const client = new PGlite();
  await client.exec('CREATE TABLE integration_settings (name TEXT PRIMARY KEY, "encryptedValue" TEXT NOT NULL, "updatedAt" TIMESTAMP)');
  const db = drizzle(client);
  const config = { provider: 'fonnte', backupProvider: 'gowa', revision: '1', fonnteToken: 'token' };
  let redisDown = false, dbDown = false;
  const deps = {
    'server-only': {}, 'node:crypto': { randomUUID }, 'drizzle-orm': orm,
    './db/client': { getDatabase: () => { if (dbDown) throw new Error('db down'); return db; } },
    './db/schema': { integrationSettings: table },
    './integration-settings-crypto': { encryptIntegrationSetting, decryptIntegrationSetting },
    './integration-settings': { getWhatsAppConfig: async () => ({ ...config }) },
    './redis': { acquireRedisLease: async () => { if (redisDown) throw new Error('redis down'); return { acquired: false }; }, writeRedisJson: async () => { if (redisDown) throw new Error('redis down'); } },
  };
  const exports = {}; new Function('exports', 'require', compiled)(exports, (name) => { if (!(name in deps)) throw new Error(name); return deps[name]; });
  return { ...exports, config, close: () => client.close(), redisDown: () => { redisDown = true; }, dbDown: () => { dbDown = true; }, db, table };
}
test('real SQL CAS serializes concurrent workers, survives Redis loss and resets config revisions', async () => {
  const f = await fixture();
  try {
    const a = f.createWhatsAppDeliveryStore({ ...f.config }); const b = f.createWhatsAppDeliveryStore({ ...f.config });
    const results = await Promise.allSettled([a.acquire(), b.acquire()]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const winner = results[0].status === 'fulfilled' ? a : b;
    await winner.save({ active: 'gowa', failures: 2, probeAfter: 60_000 }); await winner.release();
    f.redisDown();
    const recovered = f.createWhatsAppDeliveryStore({ ...f.config });
    assert.deepEqual(await recovered.acquire(), { active: 'gowa', failures: 2, probeAfter: 60_000 }); await recovered.release();
    const stale = f.createWhatsAppDeliveryStore({ ...f.config }); f.config.revision = '2';
    await assert.rejects(stale.acquire(), /CONFIGURATION_CHANGED/);
    const changed = f.createWhatsAppDeliveryStore({ ...f.config });
    assert.deepEqual(await changed.acquire(), { active: 'fonnte', failures: 0, probeAfter: 0 });
    await changed.release();
    assert.deepEqual(await f.getWhatsAppFailoverStatus('fonnte', 'gowa'), { active: 'fonnte', failoverActive: false });
    f.dbDown(); assert.throws(() => f.createWhatsAppDeliveryStore(f.config), /db down/);
  } finally { await f.close(); }
});
test('stale owner cannot overwrite replacement lease or reset its counter', async () => {
  const f = await fixture();
  try {
    const old = f.createWhatsAppDeliveryStore({ ...f.config }); await old.acquire();
    const [row] = await f.db.select().from(f.table);
    const state = JSON.parse(decryptIntegrationSetting('whatsappRuntimeState', row.encryptedValue));
    state.expires = 0;
    await f.db.update(f.table).set({ encryptedValue: encryptIntegrationSetting('whatsappRuntimeState', JSON.stringify(state)) });
    const next = f.createWhatsAppDeliveryStore({ ...f.config }); await next.acquire();
    await next.save({ active: 'gowa', failures: 2, probeAfter: 60_000 });
    await assert.rejects(old.save({ active: 'fonnte', failures: 0, probeAfter: 0 }), /LEASE_LOST/);
    await old.release(); await next.release();
    assert.equal((await f.getWhatsAppFailoverStatus('fonnte', 'gowa')).failoverActive, true);
  } finally { await f.close(); }
});
