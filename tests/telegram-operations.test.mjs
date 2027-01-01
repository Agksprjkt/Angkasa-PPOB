import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { eq } from 'drizzle-orm';
import ts from 'typescript';
import { parseTelegramMappings, parseTelegramUpdate, maskTelegramDestination, formatTelegramSuccess } from '../src/lib/telegram-operations.ts';
const require = createRequire(import.meta.url);
function load(path, dependencies = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (id) => id in dependencies ? dependencies[id] : require(id));
  return exports;
}
const schema = load('../src/lib/server/db/schema.sqlite.ts', { '@/lib/store-branding': { DEFAULT_STORE_NAME: 'Test' } });
const input = { updateId: 1, senderId: '123456', chatId: '123456', text: '/help' };
async function fixture(options = {}) {
  const client = createClient({ url: ':memory:' });
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: 'drizzle' });
  const config = { commandsEnabled: true, adminMappings: '{"123456":"admin"}', successEnabled: true, successChatId: '-100123456', ...options.config };
  await db.insert(schema.users).values([{ id: 'admin', name: 'Admin', email: 'admin@example.invalid', role: 'admin', balance: 0, createdAt: new Date(), updatedAt: new Date() }, { id: 'buyer', name: 'Buyer', email: 'buyer@example.invalid', role: 'user', balance: 20000, createdAt: new Date(), updatedAt: new Date() }]);
  await db.insert(schema.products).values({ id: 'product', name: 'Product', vendorCode: 'sku', category: 'pulsa', operator: 'Test', basePrice: 8000, sellPriceUser: 10000, sellPriceAgent: 9000, vendor: 'Digiflazz', status: 'active' });
  const order = { id: 'order', referenceId: 'PAY-ORIGINAL', idempotencyKey: 'order-key', userId: 'buyer', productId: 'product', productName: 'Test', category: 'pulsa', operator: 'Test', destination: '081234567890', amount: 10000, status: 'failed', paymentMethod: 'balance', ...options.order };
  await db.insert(schema.transactions).values(order);
  if (options.refund !== false) await db.insert(schema.balanceLedger).values({ id: 'refund', idempotencyKey: 'refund:PAY-ORIGINAL', userId: 'buyer', type: 'credit', amount: 10000, balanceBefore: 10000, balanceAfter: 20000, reference: 'PAY-ORIGINAL', note: 'Refund' });
  const common = { 'server-only': {}, '@/lib/server/db/client': { getDatabase: () => db }, '@/lib/server/db/schema': schema };
  let purchases = 0;
  const retry = load('../src/lib/server/orders/admin-retry.ts', {
    ...common,
    '@/lib/digiflazz': { createDigiflazzTransaction: async (_config, request) => { purchases++; if (options.vendorError) throw new Error('timeout'); return { refId: request.refId, status: options.vendorStatus ?? 'pending', rc: '00', message: 'Vendor result', sn: 'SECRET' }; } },
    '@/lib/server/integration-settings': { getDigiflazzConfig: async () => ({ username: 'test', apiKey: 'test', mode: 'sandbox' }) },
    '@/lib/server/wallet': load('../src/lib/server/wallet.ts', common),
    '@/lib/order-codes': { createOrderCode: () => randomUUID() },
    '@/lib/vendor-registry': { isOrderableVendor: (vendor) => vendor === 'Digiflazz' },
    '@/lib/digiflazz-protocol': { buildDigiflazzCustomerNo: (customerNo) => ({ customerNo }), mapDigiflazzStatus: (status) => status, readDigiflazzTransactionResponse: (response) => response },
  });
  const sent = [];
  class DeliveryError extends Error { constructor(status, retryAfter = 0) { super('delivery'); this.status = status; this.retryAfter = retryAfter; } }
  let syncs = 0, postpaidSyncs = 0, refreshes = 0;
  const worker = load('../src/lib/server/telegram-operations.ts', {
    'server-only': {}, './db/client': { getDatabase: () => db }, './db/schema': schema,
    './integration-settings': { getTelegramConfig: async () => config },
    '@/lib/telegram-operations': { parseTelegramMappings, maskTelegramDestination, formatTelegramSuccess },
    './telegram': { TelegramDeliveryError: DeliveryError, telegramApi: async (_method, payload) => { sent.push(payload); if (options.deliveryStatus) throw new DeliveryError(options.deliveryStatus, options.retryAfter); return { message_id: 42 }; } },
    './orders/admin-retry': retry,
    './orders/admin-sync': { syncAdminTransaction: async () => { refreshes++; return Response.json({ transaction: { status: 'pending' } }); } },
    './digiflazz-product-sync': {
      runDigiflazzProductSync: async () => { syncs++; if (options.syncError) throw new Error('sync failure'); return options.syncResult ?? { skipped: 'SYNC_ALREADY_RUNNING' }; },
      runDigiflazzPostpaidProductSync: async () => { postpaidSyncs++; if (options.syncError) throw new Error('sync failure'); return options.postpaidSyncResult ?? { result: { total: 3, synced: 3, created: 1, updated: 2, skipped: 0 } }; },
    },
    './store-settings': { getStoreSettings: async () => ({ storeName: 'Test store' }) },
  });
  return { client, db, config, worker, retry, sent, purchases: () => purchases, syncs: () => syncs, postpaidSyncs: () => postpaidSyncs, refreshes: () => refreshes, async order() { return (await db.select().from(schema.transactions))[0]; }, async balance() { return (await db.select().from(schema.users).where(eq(schema.users.id, 'buyer')))[0].balance; } };
}

test('webhook parser rejects group/channel, spoofed sender, bots and malformed callbacks', () => {
  const update = { update_id: 1, message: { text: '/help', chat: { id: 123456, type: 'private' }, from: { id: 123456 } } };
  assert.deepEqual(parseTelegramUpdate(update), input);
  for (const type of ['group', 'supergroup', 'channel']) assert.equal(parseTelegramUpdate({ ...update, message: { ...update.message, chat: { id: 123456, type } } }), null);
  assert.equal(parseTelegramUpdate({ ...update, message: { ...update.message, from: { id: 9 } } }), null);
  assert.equal(parseTelegramUpdate({ ...update, callback_query: { from: update.message.from, message: update.message, id: 'x', data: 'retry:order' } }), null);
  assert.throws(() => parseTelegramMappings('{"123":""}'));
});
test('public success decorates a transaction, names the payment method and partially hides destination and SN', () => {
  const text = formatTelegramSuccess({ referenceId: 'PAY-FULL-CODE', productName: 'Test', destination: '081234567890', amount: 10000, paymentMethod: 'balance', sn: '1234567890123456', updatedAt: new Date('2026-01-01T00:00:00Z') }, 'Store');
  assert.match(text, /TRANSAKSI BERHASIL/);
  assert.match(text, /PAY-FULL-CODE/);
  assert.match(text, /Metode bayar: Saldo/);
  assert.match(text, /081\*\*\*\*90/);
  assert.match(text, /1234\*{9}456/);
  assert.doesNotMatch(text, /081234567890|1234567890123456/);
  assert.equal(maskTelegramDestination('user@example.com'), '[disamarkan]');
});
test('allowlist requires current application admin and constant-time webhook secret match', async () => {
  const f = await fixture(); try {
    assert.equal(await f.worker.telegramActor(input), 'admin');
    assert.equal(await f.worker.telegramActor({ senderId: 'other' }), null);
    assert.equal(f.worker.telegramSecretMatches('x'.repeat(32), 'x'.repeat(32)), true);
    assert.equal(f.worker.telegramSecretMatches('bad', 'x'.repeat(32)), false);
    await f.db.update(schema.users).set({ role: 'user' }).where(eq(schema.users.id, 'admin'));
    assert.equal(await f.worker.telegramActor(input), null);
  } finally { f.client.close(); }
});
test('duplicate update, rate limit, worker restart and duplicate delivery claim are durable', async () => {
  const f = await fixture(); try {
    await f.worker.enqueueTelegramUpdate(input, 'admin'); await f.worker.enqueueTelegramUpdate(input, 'admin');
    assert.equal((await f.db.select().from(schema.telegramJobs).where(eq(schema.telegramJobs.kind, 'update'))).length, 1);
    await f.db.update(schema.telegramJobs).set({ status: 'running', leaseUntil: new Date(0), leaseToken: 'crashed' }).where(eq(schema.telegramJobs.id, 'update:1'));
    const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await f.db.insert(schema.telegramJobs).values([
      { id: 'rate:old', kind: 'rate', payload: '{}', status: 'done', attempts: 1, availableAt: old, createdAt: old },
      { id: 'update:old', kind: 'update', payload: '{}', status: 'done', attempts: 1, availableAt: old, createdAt: old },
    ]);
    const expiredActionId = randomUUID();
    await f.db.insert(schema.telegramActions).values({ id: expiredActionId, actorId: 'admin', chatId: input.chatId, action: 'old', payload: '{}', expiresAt: old });
    await f.worker.processTelegramJobs(); await f.worker.processTelegramJobs();
    assert.equal(f.sent.length, 1);
    assert.equal((await f.db.select().from(schema.telegramJobs).where(eq(schema.telegramJobs.id, 'reply:1')))[0].messageId, '42');
    assert.equal((await f.db.select().from(schema.telegramJobs).where(eq(schema.telegramJobs.id, 'rate:old'))).length, 0);
    assert.equal((await f.db.select().from(schema.telegramJobs).where(eq(schema.telegramJobs.id, 'update:old'))).length, 0);
    assert.equal((await f.db.select().from(schema.telegramActions).where(eq(schema.telegramActions.id, expiredActionId))).length, 0);
    for (let i = 2; i <= 20; i++) assert.equal(await f.worker.enqueueTelegramUpdate({ ...input, updateId: i }, 'admin'), true);
    assert.equal(await f.worker.enqueueTelegramUpdate({ ...input, updateId: 21 }, 'admin'), false);
  } finally { f.client.close(); }
});
test('expired, wrong-owner and reused callback never sync; confirmed sync reports lock', async () => {
  const f = await fixture(); try {
    const expiredId = randomUUID();
    await f.db.insert(schema.telegramActions).values({ id: expiredId, actorId: 'admin', chatId: input.chatId, action: 'sync', payload: '{}', expiresAt: new Date(0) });
    await f.worker.enqueueTelegramUpdate({ ...input, actionId: expiredId }, 'admin'); await f.worker.processTelegramJobs(); assert.equal(f.syncs(), 0);
    const wrongOwnerId = randomUUID();
    await f.db.insert(schema.telegramActions).values({ id: wrongOwnerId, actorId: 'other', chatId: input.chatId, action: 'sync', payload: '{}', expiresAt: new Date(Date.now() + 60000) });
    await f.worker.enqueueTelegramUpdate({ ...input, updateId: 2, actionId: wrongOwnerId }, 'admin'); await f.worker.processTelegramJobs(); assert.equal(f.syncs(), 0);
    const id = randomUUID();
    await f.db.insert(schema.telegramActions).values({ id, actorId: 'admin', chatId: input.chatId, action: 'sync', payload: '{}', expiresAt: new Date(Date.now() + 60000) });
    await f.worker.enqueueTelegramUpdate({ ...input, updateId: 3, actionId: id }, 'admin'); await f.worker.processTelegramJobs(); assert.equal(f.syncs(), 1);
    await f.worker.enqueueTelegramUpdate({ ...input, updateId: 4, actionId: id }, 'admin'); await f.worker.processTelegramJobs(); assert.equal(f.syncs(), 1);
    assert.ok(f.sent.some((message) => message.text.includes('SYNC_ALREADY_RUNNING')));
  } finally { f.client.close(); }
});
test('manual sync confirms first, reports completed counts, and gives a failure response', async () => {
  for (const syncError of [false, true]) {
    const f = await fixture({ syncError, syncResult: { result: { total: 12, synced: 10, created: 2, updated: 8, skipped: 2 } } }); try {
      await f.worker.enqueueTelegramUpdate({ ...input, text: '/sync' }, 'admin');
      await f.worker.processTelegramJobs();
      assert.equal(f.syncs(), 0);
      const callbackData = f.sent[0].reply_markup.inline_keyboard[0][0].callback_data;
      await f.worker.enqueueTelegramUpdate({ ...input, updateId: 2, text: '', actionId: callbackData }, 'admin');
      await f.worker.processTelegramJobs();
      assert.equal(f.syncs(), 1);
      assert.ok(f.sent[1].text.includes(syncError
        ? 'Sinkronisasi produk gagal.'
        : 'Total: 12\nDiproses: 10\nBaru: 2\nDiperbarui: 8\nDilewati: 2'));
    } finally { f.client.close(); }
  }
});
test('manual postpaid sync uses its matching catalog synchronizer', async () => {
  const f = await fixture(); try {
    await f.worker.enqueueTelegramUpdate({ ...input, text: '/sync' }, 'admin');
    await f.worker.processTelegramJobs();
    const callbackData = f.sent[0].reply_markup.inline_keyboard[1][0].callback_data;
    await f.worker.enqueueTelegramUpdate({ ...input, updateId: 2, text: '', actionId: callbackData }, 'admin');
    await f.worker.processTelegramJobs();
    assert.equal(f.syncs(), 0);
    assert.equal(f.postpaidSyncs(), 1);
    assert.match(f.sent[1].text, /Sinkronisasi pascabayar selesai/);
  } finally { f.client.close(); }
});
test('retry rejects missing refund, changed confirmation amount, insufficient balance and revoked actor', async () => {
  for (const scenario of ['refund', 'amount', 'balance', 'actor']) {
    const f = await fixture({ refund: scenario !== 'refund' }); try {
      const order = await f.order();
      if (scenario === 'balance') await f.db.update(schema.users).set({ balance: 1 }).where(eq(schema.users.id, 'buyer'));
      const response = await f.retry.retryAdminTransaction(scenario === 'actor' ? 'buyer' : 'admin', 'order', { referenceId: order.referenceId, amount: scenario === 'amount' ? 1 : order.amount, updatedAt: order.updatedAt.toISOString() });
      assert.ok(response.status >= 400); assert.equal(f.purchases(), 0);
    } finally { f.client.close(); }
  }
});
test('concurrent dashboard and Telegram retry debit once; pending and ambiguous outcomes cannot retry', async () => {
  for (const vendorError of [false, true]) {
    const f = await fixture({ vendorError }); try {
      const order = await f.order(); const expected = { referenceId: order.referenceId, amount: order.amount, updatedAt: order.updatedAt.toISOString() };
      await Promise.all([f.retry.retryAdminTransaction('admin', 'order'), f.retry.retryAdminTransaction('admin', 'order', expected)]);
      assert.equal(f.purchases(), 1); assert.equal(await f.balance(), 10000); assert.equal((await f.order()).status, 'pending');
      await f.retry.retryAdminTransaction('admin', 'order'); assert.equal(f.purchases(), 1);
    } finally { f.client.close(); }
  }
});
test('failed retry refunds once; success creates outbox atomically without historical replay', async () => {
  for (const vendorStatus of ['failed', 'success']) {
    const f = await fixture({ vendorStatus }); try {
      await f.db.insert(schema.telegramRuntime).values({ id: 'success', channelId: '-100123456' });
      assert.equal((await f.db.select().from(schema.telegramJobs)).length, 0);
      const response = await f.retry.retryAdminTransaction('admin', 'order'); assert.equal(response.status, 200);
      assert.equal(await f.balance(), vendorStatus === 'failed' ? 20000 : 10000);
      assert.equal((await f.order()).status, vendorStatus);
      if (vendorStatus === 'success') {
        const jobs = await f.db.select().from(schema.telegramJobs);
        assert.equal(jobs.filter((job) => job.kind === 'success').length, 1);
        assert.equal(jobs.filter((job) => job.kind === 'audit').length, 1);
        await f.worker.processTelegramJobs(); assert.equal(f.sent.length, 1); assert.equal(f.sent[0].chat_id, '-100123456');
      }
    } finally { f.client.close(); }
  }
});
test('outbox rolls back with order; 429 honors retry_after and forbidden destination is permanent', async () => {
  for (const deliveryStatus of [429, 403]) {
    const f = await fixture({ deliveryStatus, retryAfter: 120 }); try {
      await f.db.insert(schema.telegramRuntime).values({ id: 'success', channelId: '-100123456' });
      await assert.rejects(f.db.transaction(async (tx) => { await tx.update(schema.transactions).set({ status: 'success' }); throw new Error('rollback'); }));
      assert.equal((await f.db.select().from(schema.telegramJobs)).length, 0);
      await f.db.update(schema.transactions).set({ status: 'success' });
      await f.worker.processTelegramJobs(); const [job] = await f.db.select().from(schema.telegramJobs);
      assert.equal(job.status, deliveryStatus === 429 ? 'pending' : 'failed');
      if (deliveryStatus === 429) assert.ok(job.availableAt.getTime() >= Date.now() + 110000);
      assert.equal((await f.order()).status, 'success'); assert.equal(f.purchases(), 0);
    } finally { f.client.close(); }
  }
});

function destinationLookup({ forum = false, webhook = true, type = 'supergroup', status, role = 'admin' } = {}) {
  const calls = [];
  const chat = { id: -1001234567890, type, title: 'Demo', is_forum: forum };
  class TelegramDeliveryError extends Error {}
  const { POST } = load('../src/app/api/admin/settings/telegram/route.ts', {
    'next/server': { NextResponse: Response },
    '@/lib/server/auth': { getAuth: () => ({ api: { getSession: async () => ({ user: { role } }) } }) },
    '@/lib/server/system-config': { getAuthSettings: () => ({ baseUrl: 'https://store.example' }) },
    '@/lib/server/integration-settings': { getTelegramConfig: () => ({ botToken: 'test-only' }) },
    '@/lib/server/telegram': {
      TelegramDeliveryError,
      telegramApi: async (method, body) => {
        calls.push([method, body]);
        if (status) throw Object.assign(new TelegramDeliveryError(), { status });
        if (method === 'getChat') return chat;
        if (method === 'getWebhookInfo') return { url: webhook ? 'https://example.invalid/webhook' : '' };
        assert.fail('Lookup must not change bot settings or send messages');
      },
    },
  });
  return { calls, async lookup(chatId) {
    const response = await POST({ headers: {}, json: async () => ({ action: 'discover-destination', chatId }) });
    return { status: response.status, ...await response.json() };
  } };
}

test('Telegram resolves a public message URL or handle with getChat, never using message 6 as a topic', async (t) => {
  const { lookup, calls } = destinationLookup({ forum: true });
  const poll = t.mock.method(globalThis, 'fetch', async () => Response.json({ result: [] }));
  for (const value of ['https://t.me/aprouniverse/6', '@aprouniverse', 't.me/aprouniverse/6?single']) {
    const result = await lookup(value);
    assert.equal(result.status, 200);
    assert.equal(result.chats[0].id, '-1001234567890');
    assert.deepEqual(result.chats[0].threadIds, []);
    assert.deepEqual(calls.splice(0), [['getChat', { chat_id: '@aprouniverse' }], ['getWebhookInfo', {}]]);
  }
  assert.equal(poll.mock.callCount(), 0);
});

test('Telegram private links distinguish a forum topic from a message and support numeric IDs', async () => {
  const { lookup, calls } = destinationLookup({ forum: true });
  const result = await lookup('https://t.me/c/1234567890/42/90');
  assert.deepEqual(result.chats[0].threadIds, [42]);
  assert.deepEqual(calls[0], ['getChat', { chat_id: '-1001234567890' }]);
  assert.deepEqual((await lookup('https://t.me/c/1234567890/6')).chats[0].threadIds, []);
  assert.deepEqual((await lookup('-1001234567890')).chats[0].threadIds, []);
});

test('Telegram only uses the matching forum message when polling is available', async (t) => {
  const { lookup } = destinationLookup({ forum: true, webhook: false });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, result: [
    { message: { chat: { id: -1001234567890 }, message_id: 7, message_thread_id: 99 } },
    { message: { chat: { id: -1001234567890 }, message_id: 6, message_thread_id: 3 } },
  ] }));
  assert.deepEqual((await lookup('https://t.me/aprouniverse/6')).chats[0].threadIds, [3]);
});

test('Telegram returns the verified group even when optional topic discovery times out', async (t) => {
  const { lookup } = destinationLookup({ forum: true, webhook: false });
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('timeout'); });
  const result = await lookup('@aprouniverse');
  assert.equal(result.status, 200);
  assert.equal(result.chats[0].id, '-1001234567890');
  assert.deepEqual(result.chats[0].threadIds, []);
});

test('Telegram lookup rejects invite URLs, non-admins, inaccessible chats and private conversations', async () => {
  const { lookup, calls } = destinationLookup();
  for (const link of ['https://t.me/+invite', 'https://t.me/joinchat/secret', 'https://example.invalid/aprouniverse/6']) {
    assert.equal((await lookup(link)).error, 'INVALID_TELEGRAM_CHAT_ID');
  }
  assert.equal(calls.length, 0);
  assert.equal((await destinationLookup({ role: 'user' }).lookup('@aprouniverse')).status, 403);
  assert.equal((await destinationLookup({ status: 400 }).lookup('@aprouniverse')).error, 'TELEGRAM_CHAT_NOT_FOUND');
  assert.equal((await destinationLookup({ type: 'private' }).lookup('12345678')).error, 'TELEGRAM_GROUP_REQUIRED');
});
