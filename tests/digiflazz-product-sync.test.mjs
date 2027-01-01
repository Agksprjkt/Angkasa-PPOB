import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as sqlite } from 'drizzle-orm/libsql';
import { migrate as migrateSqlite } from 'drizzle-orm/libsql/migrator';
import { drizzle as postgres } from 'drizzle-orm/pglite';
import ts from 'typescript';
import { calculateDigiflazzSellPrices } from '../src/lib/digiflazz-product-pricing.ts';
import {
  getNextDigiflazzProductSyncAt,
  isDigiflazzProductSyncDue,
  parseProductSyncInterval,
  resolveProductSyncInterval,
} from '../src/lib/digiflazz-product-sync-schedule.ts';
import { clampToSyncWindow, defaultOperationalHours, isSyncAllowed } from '../src/lib/operational-hours.ts';
import { resolveVariant } from '../src/lib/product-variant.ts';

test('product type comes from the Digiflazz type field', () => {
  assert.deepEqual(
    resolveVariant({ type: 'Combo Lite', productName: 'XL Combo Lite S', category: 'data' }),
    { variant: 'Combo Lite', source: 'type' },
  );
  assert.deepEqual(
    resolveVariant({ type: 'FlexMax', productName: 'XL Data FlexMax 6 GB', category: 'data' }),
    { variant: 'FlexMax', source: 'type' },
  );
});

test('generic types fall back to the product name, longest keyword first', () => {
  assert.deepEqual(
    resolveVariant({ type: 'Umum', productName: 'XL Xtra Combo Flex S 28 Hari', category: 'data' }),
    { variant: 'Xtra Combo Flex', source: 'name' },
  );
  assert.deepEqual(
    resolveVariant({ type: null, productName: 'XL FlexMax 10 GB', category: 'data' }),
    { variant: 'Flexmax', source: 'name' },
  );
});

test('flat categories never get a product type', () => {
  for (const category of ['pulsa', 'pln', 'ewallet', 'tagihan', 'game']) {
    assert.deepEqual(
      resolveVariant({ type: 'Combo Lite', productName: 'XL Combo Lite', category }),
      { variant: null, source: 'none' },
    );
  }
});

test('unmatched names leave the type empty instead of guessing', () => {
  assert.deepEqual(
    resolveVariant({ type: '-', productName: 'XL 10 GB', category: 'data' }),
    { variant: null, source: 'none' },
  );
});

test('sync pricing applies customer and Member markups independently', () => {
  assert.deepEqual(
    calculateDigiflazzSellPrices(
      10_000,
      { basePrice: 9_000, sellPriceUser: 9_500, sellPriceAgent: 9_200 },
      {
        pricingType: 'percent',
        pricingValue: 10,
        memberPricingType: 'fixed',
        memberPricingValue: 300,
      },
    ),
    { sellPriceUser: 11_000, sellPriceAgent: 10_300 },
  );
});

test('sync pricing preserves separate existing nominal markups without provider rules', () => {
  assert.deepEqual(
    calculateDigiflazzSellPrices(
      12_000,
      { basePrice: 10_000, sellPriceUser: 10_500, sellPriceAgent: 10_200 },
      undefined,
    ),
    { sellPriceUser: 12_500, sellPriceAgent: 12_200 },
  );
});

test('new products start at provider cost when no markup rule exists', () => {
  assert.deepEqual(
    calculateDigiflazzSellPrices(8_000, undefined, undefined),
    { sellPriceUser: 8_000, sellPriceAgent: 8_000 },
  );
});

test('auto-sync becomes due only when enabled and its timestamp has arrived', () => {
  const now = new Date('2026-11-15T00:00:00.000Z');
  assert.equal(isDigiflazzProductSyncDue(false, null, now), false);
  assert.equal(isDigiflazzProductSyncDue(true, null, now), true);
  assert.equal(
    isDigiflazzProductSyncDue(true, '2026-11-16T00:00:00.000Z', now),
    false,
  );
  assert.equal(
    isDigiflazzProductSyncDue(true, '2026-11-14T00:00:00.000Z', now),
    true,
  );
  assert.equal(isDigiflazzProductSyncDue(true, 'invalid', now), true);
});

test('auto-sync schedule accepts a 30-minute interval', () => {
  const start = new Date('2026-11-15T00:00:00.000Z');
  const next = getNextDigiflazzProductSyncAt(start, '30m');
  assert.equal(next.toISOString(), '2026-11-15T00:30:00.000Z');
  assert.equal(isDigiflazzProductSyncDue(true, next.toISOString(), next), true);
});

test('auto-sync interval adds the selected day intervals', () => {
  const start = new Date('2026-11-15T00:00:00.000Z');
  assert.equal(
    getNextDigiflazzProductSyncAt(start, '14d').toISOString(),
    '2026-11-29T00:00:00.000Z',
  );
  assert.equal(
    getNextDigiflazzProductSyncAt(start, '30d').toISOString(),
    '2026-12-15T00:00:00.000Z',
  );
});

test('saved day-based interval values stay compatible with explicit interval IDs', () => {
  assert.equal(parseProductSyncInterval('30m'), '30m');
  assert.equal(parseProductSyncInterval('7d'), '7d');
  assert.equal(parseProductSyncInterval('1'), '1d');
  assert.equal(parseProductSyncInterval('14'), '14d');
  assert.equal(parseProductSyncInterval('invalid'), null);
});

test('a next run landing in the cutoff minutes is pushed to the 05:00 window', () => {
  const config = defaultOperationalHours;
  // 22:00Z is 05:00 WIB and 15:00Z is 22:00 WIB, so a config finishing at
  // 15:30Z (22:30 WIB) would otherwise schedule a run at 22:30 instead of 05:00.
  const completedAt = new Date('2026-11-15T15:30:00.000Z');
  const naive = getNextDigiflazzProductSyncAt(completedAt, '30m');
  assert.equal(naive.toISOString(), '2026-11-15T16:00:00.000Z', 'the raw interval lands at 23:00 WIB');
  assert.equal(isSyncAllowed(naive, config), false);
  assert.equal(
    clampToSyncWindow(naive, config).toISOString(),
    '2026-11-15T22:00:00.000Z',
    'the clamp moves it to 05:00 WIB',
  );
});

test('a next run already inside the window is left alone', () => {
  const config = defaultOperationalHours;
  const naive = getNextDigiflazzProductSyncAt(new Date('2026-11-15T03:00:00.000Z'), '30m');
  assert.equal(clampToSyncWindow(naive, config).toISOString(), naive.toISOString());
});

test('explicit interval wins unless a legacy day override comes from the environment', () => {
  assert.deepEqual(
    resolveProductSyncInterval({
      currentValue: '30m',
      currentSource: 'dashboard',
      legacyValue: '7',
      legacySource: 'dashboard',
      defaultValue: '1d',
    }),
    {
      interval: '30m',
      intervalSource: 'dashboard',
      intervalEditable: true,
    },
  );
  assert.deepEqual(
    resolveProductSyncInterval({
      currentValue: '30m',
      currentSource: 'dashboard',
      legacyValue: '14',
      legacySource: 'environment',
      defaultValue: '1d',
    }),
    {
      interval: '14d',
      intervalSource: 'environment',
      intervalEditable: false,
    },
  );
});

const require = createRequire(import.meta.url);
function loadModule(path, dependencies) {
  const source = readFileSync(new URL(`../src/lib/${path}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (id) => {
    if (id in dependencies) return dependencies[id];
    if (id.startsWith('@/lib/')) return require(`../src/lib/${id.slice(6)}.ts`);
    return require(id);
  });
  return exports;
}

for (const dialect of ['sqlite', 'postgres']) {
  test(`${dialect}: unchanged prepaid and postpaid conflicts leave updatedAt untouched`, async (t) => {
    const pg = dialect === 'postgres';
    const client = pg ? new PGlite() : createClient({ url: ':memory:' });
    t.after(() => client.close());
    const db = pg ? postgres(client) : sqlite(client);
    const folder = new URL(pg ? '../drizzle/postgres-runtime/' : '../drizzle/', import.meta.url);
    if (pg) {
      for (const file of readdirSync(folder).filter((name) => name.endsWith('.sql')).sort()) {
        await client.exec(readFileSync(new URL(file, folder), 'utf8'));
      }
    } else {
      await migrateSqlite(db, { migrationsFolder: fileURLToPath(folder) });
    }
    const branding = require('../src/lib/store-branding.ts');
    const schema = loadModule(`server/db/schema.${dialect}`, {
      '@/lib/store-branding': branding, '../../store-branding': branding,
    });
    const prepaid = { buyer_sku_code: 'P', product_name: 'Pulsa', brand: 'XL', category: 'Pulsa', price: 10000 };
    const postpaid = { buyer_sku_code: 'B', product_name: 'Bill', brand: 'PLN', admin: 2000 };
    const dependencies = {
      'server-only': {},
      '@/lib/server/db/client': { getDatabase: () => db },
      '@/lib/server/db/schema': schema,
      '@/lib/server/integration-settings': { getDigiflazzConfig: () => ({ username: 'test', apiKey: 'test', mode: 'sandbox' }) },
      '@/lib/digiflazz': { fetchDigiflazzPriceList: (_, cmd) => ({ total: 1, products: [cmd === 'pasca' ? postpaid : prepaid] }) },
      '@/lib/server/catalog-cache': { invalidateCatalog() {} },
      '@/lib/server/telegram': { sendTelegramMessage: () => true },
      '@/lib/server/redis': {},
      '@/lib/server/operational-hours-config': {},
    };
    dependencies['@/lib/server/product-health'] = loadModule('server/product-health', dependencies);
    const sync = loadModule('server/digiflazz-product-sync', dependencies);
    const products = schema.products;
    const read = () => db.select().from(products).orderBy(products.vendorCode);
    const repeat = { total: 1, synced: 1, created: 0, updated: 1, skipped: 0 };
    await sync.syncDigiflazzProducts();
    await sync.syncDigiflazzPostpaidProducts();
    const stamp = new Date('2020-01-01T00:00:00Z');
    await db.update(products).set({ updatedAt: stamp, pricingSource: 'manual', sellPriceUser: 13000, sellPriceAgent: 11000, status: 'active' });
    const before = await read();
    postpaid.admin = 3000;
    assert.deepEqual(await sync.syncDigiflazzProducts(), repeat);
    assert.deepEqual(await sync.syncDigiflazzPostpaidProducts(), repeat);
    assert.deepEqual(await read(), before);

    prepaid.price += 500;
    postpaid.brand = 'PLN Baru';
    await sync.syncDigiflazzProducts();
    await sync.syncDigiflazzPostpaidProducts();
    const [bill, pulsa] = await read();
    assert.equal(bill.operator, 'PLN Baru');
    assert.equal(bill.basePrice, 2000);
    assert.equal(bill.sellPriceUser, 13000);
    assert.deepEqual([pulsa.sellPriceUser, pulsa.sellPriceAgent], [13500, 11500]);
    assert.ok(bill.updatedAt > stamp && pulsa.updatedAt > stamp);

    prepaid.seller_product_status = false;
    await sync.syncDigiflazzProducts();
    const [, down] = await read();
    assert.equal(down.status, 'inactive');
    assert.equal(down.disabledBy, 'system');
    await db.update(products).set({ disabledAt: stamp });
    prepaid.seller_product_status = true;
    await sync.syncDigiflazzProducts();
    assert.equal((await read())[1].status, 'active');
  });
}
