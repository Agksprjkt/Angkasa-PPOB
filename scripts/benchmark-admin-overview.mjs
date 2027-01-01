import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createClient } from '@libsql/client';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as sqlite } from 'drizzle-orm/libsql';
import { drizzle as postgres } from 'drizzle-orm/pglite';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const size = 50000;
const batch = 200;
const now = Date.now() - 60_000;

// Use the actual handler, with no application config, network or persistent DB.
function load(path, deps) {
  const source = read(path);
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (id) => {
    if (id in deps) return deps[id];
    if (id === 'drizzle-orm' || id.startsWith('drizzle-orm/')) return require(id);
    throw new Error(`Unexpected benchmark dependency: ${id}`);
  });
  return exports;
}

function overview(db, pg) {
  const branding = { DEFAULT_STORE_NAME: 'Demo' };
  const schema = load(`src/lib/server/db/schema.${pg ? 'postgres' : 'sqlite'}.ts`, {
    '@/lib/store-branding': branding, '../../store-branding': branding,
  });
  const route = load('src/app/api/admin/overview/route.ts', {
    'next/server': { NextResponse: Response },
    '@/lib/server/authorization': { isAdministrator: () => true },
    '@/lib/server/db/client': { getDatabase: () => db },
    '@/lib/server/db/schema': schema,
    '@/lib/server/rate-limit': { sqlTimestamp: (date) => pg ? date.toISOString() : date.getTime() },
  });
  return async (period) => {
    const response = await route.GET({ nextUrl: { searchParams: new URLSearchParams({ period }) } });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.period, period);
    assert.equal(result.recentTransactions.length, 10);
    assert.equal(result.recentMutations.length, 10);
    delete result.generatedAt;
    return result;
  };
}

function seed(pg, offset, rows) {
  const series = pg ? `generate_series(${offset + 1}, ${offset + rows}) AS s(i)`
    : `(WITH RECURSIVE s(i) AS (SELECT ${offset + 1} UNION ALL SELECT i+1 FROM s WHERE i < ${offset + rows}) SELECT i FROM s)`;
  const time = `${now} + (i - ${size}) * ${pg ? '300000::bigint' : '300000'}`;
  const stamp = pg ? `to_timestamp((${time}) / 1000.0)` : time;
  const uid = `'u' || (i % 1000)`;
  return `INSERT INTO transactions (id, "referenceId", "idempotencyKey", "userId", "productId", "productName", category, operator, destination, amount, profit, status, "paymentMethod", "createdAt")
    SELECT 't'||i, 'r'||i, 'k'||i, ${uid}, 'sku', 'Pulsa 10000', 'pulsa', 'Test', 'demo', 11000, 1000,
    CASE WHEN i%100=0 THEN 'pending' WHEN i%10=1 THEN 'failed' ELSE 'success' END, 'balance', ${stamp} FROM ${series};
    INSERT INTO balance_ledger (id, "idempotencyKey", "userId", type, amount, "balanceBefore", "balanceAfter", reference, note, "createdAt")
    SELECT 'l'||i, 'd'||i, ${uid}, 'debit', 11000, 21000, 10000, 'r'||i, 'Test', ${stamp} FROM ${series};`;
}

async function median(run) {
  await run();
  const samples = [];
  for (let i = 0; i < 7; i++) {
    const start = performance.now();
    await run();
    samples.push(performance.now() - start);
  }
  return samples.sort((a, b) => a - b)[3].toFixed(2);
}

for (const pg of [false, true]) {
  const client = pg ? new PGlite() : createClient({ url: ':memory:' });
  try {
    const exec = (sql) => pg ? client.exec(sql) : client.executeMultiple(sql);
    const folder = pg ? 'drizzle/postgres-runtime' : 'drizzle';
    const entries = JSON.parse(read(`${folder}/meta/_journal.json`)).entries;
    const migration = entries.findIndex(({ tag }) => tag.endsWith('_admin_overview'));
    assert.ok(migration > 0, 'Missing overview migration');
    for (const { tag } of entries.slice(0, migration)) {
      await exec(read(`${folder}/${tag}.sql`));
    }
    const epoch = pg ? 'now()' : now;
    await exec(`INSERT INTO "user" (id, name, email, "createdAt", "updatedAt")
      SELECT 'u'||i, 'Demo '||i, 'u'||i||'@example.invalid', ${epoch}, ${epoch} FROM ${pg ? 'generate_series(0,999) AS s(i)' : '(WITH RECURSIVE s(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM s WHERE i < 999) SELECT i FROM s)'};`);
    await exec(seed(pg, 0, size));
    const statements = [];
    const logger = { logQuery(sql, params) {
      if (sql.includes('order by') && statements.length < 2) statements.push({ sql, params });
    } };
    const get = overview(pg ? postgres(client, { logger }) : sqlite(client, { logger }), pg);
    const baseline = {};
    for (const indexed of [false, true]) {
      if (indexed) {
        await exec(read(`${folder}/${entries[migration].tag}.sql`));
      }
      await exec('ANALYZE transactions; ANALYZE balance_ledger; ANALYZE "user";');
      console.log(pg ? 'PGlite' : 'SQLite', indexed ? 'indexed' : 'baseline');
      for (const period of ['7d', '30d', 'all']) {
        statements.length = 0;
        const result = await get(period);
        if (!indexed) baseline[period] = result;
        else assert.deepEqual(result, baseline[period]);
        if (period === '7d') {
          assert.equal(statements.length, 2);
          for (const { sql, params } of statements) {
            const rows = pg ? (await client.query(`EXPLAIN ${sql}`, params)).rows : (await client.execute({sql: `EXPLAIN QUERY PLAN ${sql}`, args: params})).rows;
            console.log(rows.map((row) => row.detail ?? row['QUERY PLAN']).filter((step) => /SCAN |Sort |Scan |TEMP B-TREE/i.test(step)).join('; ').slice(0, 260));
          }
        }
        console.log(period, await median(() => get(period)), 'ms');
      }
      // Roll back each sample so reads always compare identical records.
      console.log('write', batch, 'pairs', await median(() => exec(`BEGIN; ${seed(pg, size, batch)} ROLLBACK;`)), 'ms');
    }
  } finally {
    await client.close();
  }
}
