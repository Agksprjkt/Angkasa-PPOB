import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function load(path, dependencies) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (id) => dependencies[id] ?? require(id));
  return exports;
}

test('admin directory searches beyond 500 accounts, separates totals, and rejects non-admins', async (t) => {
  const client = createClient({ url: ':memory:' });
  t.after(() => client.close());
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: 'drizzle' });
  const schema = load('../src/lib/server/db/schema.sqlite.ts', { '@/lib/store-branding': { DEFAULT_STORE_NAME: 'Test' } });
  const { GET } = load('../src/app/api/admin/users/route.ts', {
    'next/server': { NextResponse: Response },
    '@/lib/server/auth': { getAuth: () => ({ api: { getSession: async ({ headers }) => ({ user: { role: headers.role } }) } }) },
    '@/lib/server/db/client': { getDatabase: () => db },
    '@/lib/server/db/schema': schema,
    '@/lib/server/wallet': {},
  });
  const get = (params, role = 'admin') => GET({ headers: { role }, nextUrl: { searchParams: new URLSearchParams(params) } });
  assert.equal((await get({}, 'user')).status, 403);
  assert.equal((await get({ page: '0' })).status, 400);
  const accounts = Array.from({ length: 501 }, (_, n) => ({
    id: `old-${String(n).padStart(3, '0')}`, name: n ? 'Anggota' : 'Yoga_100%', email: `buyer${n}@example.invalid`,
    publicId: n === 500 ? 'AP001' : null, createdAt: new Date(1000), updatedAt: new Date(1000),
  }));
  for (let i = 0; i < accounts.length; i += 50) await db.insert(schema.users).values(accounts.slice(i, i + 50));
  const first = await (await get({})).json();
  assert.equal(first.total, 501);
  assert.equal(first.users.length, 50);
  assert.equal(first.totalPages, 11);
  assert.equal(first.users[0].id, 'old-500');
  assert.equal('commissionBalance' in first.users[0], false);
  const last = await (await get({ page: '11' })).json();
  assert.deepEqual(last.users.map((row) => row.id), ['old-000']);
  for (const q of ['yOgA', '100%', '_', 'buyer0@']) {
    const result = await (await get({ q, page: '11' })).json();
    assert.equal(result.total, 501);
    assert.equal(result.matched, 1);
    assert.equal(result.page, 1);
    assert.equal(result.users[0].id, 'old-000');
  }
  assert.equal((await (await get({ q: 'ap001' })).json()).users[0].id, 'old-500');
  assert.equal((await (await get({ q: 'missing' })).json()).matched, 0);
});
