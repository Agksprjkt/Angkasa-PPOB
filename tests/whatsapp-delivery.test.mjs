import assert from 'node:assert/strict';
import test from 'node:test';
import { deliverWhatsApp, isWhatsAppDeliveryUnconfirmed, sendWithProvider, testWhatsAppConnection, WhatsAppDeliveryError } from '../src/lib/server/whatsapp-delivery.ts';
import { createGowaStatusRequest, createGowaTextRequest } from '../src/lib/server/gowa-request.ts';
import { validateWhatsAppProvider } from '../src/lib/server/whatsapp-config.ts';
const config = { provider: 'fonnte', backupProvider: 'gowa', fonnteToken: 'token', gowaBaseUrl: 'https://example.com/proxy', gowaUsername: 'api', gowaPassword: 'secret', gowaDeviceId: 'device' };
function fixture(options = {}) {
  let state = { active: config.provider, failures: 0, probeAfter: 0 };
  let locked = false;
  const calls = [];
  const store = {
    acquire: async () => { if (locked || options.readFail) throw new Error('busy/storage'); locked = true; return { ...state }; },
    save: async (next) => { if (options.writeFail) throw new Error('storage'); state = { ...next }; },
    release: async () => { locked = false; },
  };
  const send = async (provider) => { calls.push(provider); if (provider === config.provider && options.failure) throw new WhatsAppDeliveryError(options.failure); };
  return { run: (cfg = config, now = () => 0, sender = send) => deliverWhatsApp(cfg, '+628123456789', 'hello', store, sender, async () => ({ connected: true }), now), calls, state: () => state, store };
}
test('two confirmed failures switch once; backup success never restores primary', async () => {
  const f = fixture({ failure: 'safe' });
  await assert.rejects(f.run()); await f.run(); await f.run();
  assert.deepEqual(f.calls, ['fonnte', 'fonnte', 'gowa', 'gowa']);
  assert.equal(f.state().failures, 2); assert.equal(f.state().active, 'gowa');
});
test('primary success resets consecutive failures', async () => {
  const options = { failure: 'safe' }; const f = fixture(options);
  await assert.rejects(f.run()); options.failure = null; await f.run();
  options.failure = 'safe'; await assert.rejects(f.run());
  assert.equal(f.state().failures, 1); assert.equal(f.state().active, 'fonnte');
});
test('ambiguous and invalid-recipient outcomes never fail over', async () => {
  for (const failure of ['unknown', 'rejected']) {
    const f = fixture({ failure });
    await assert.rejects(f.run()); await assert.rejects(f.run());
    assert.deepEqual(f.calls, ['fonnte', 'fonnte']); assert.equal(f.state().failures, 0);
  }
  const f = fixture();
  await assert.rejects(deliverWhatsApp(config, 'bad', 'message', f.store), /RECIPIENT/);
  assert.deepEqual(f.calls, []);
});
test('only ambiguous provider outcomes can continue recovery with an unconfirmed delivery', () => {
  assert.equal(isWhatsAppDeliveryUnconfirmed(new WhatsAppDeliveryError('unknown')), true);
  assert.equal(isWhatsAppDeliveryUnconfirmed(new WhatsAppDeliveryError('safe')), false);
  assert.equal(isWhatsAppDeliveryUnconfirmed(new WhatsAppDeliveryError('rejected')), false);
  assert.equal(isWhatsAppDeliveryUnconfirmed(new Error('WHATSAPP_DELIVERY_UNKNOWN_DO_NOT_RETRY')), false);
});
test('no backup stops after threshold until bounded cooldown', async () => {
  const f = fixture({ failure: 'safe' }); const cfg = { ...config, backupProvider: undefined };
  await assert.rejects(f.run(cfg)); await assert.rejects(f.run(cfg), /BACKUP_REQUIRED/);
  await assert.rejects(f.run(cfg), /BACKUP_REQUIRED/); assert.equal(f.calls.length, 2);
  await f.run(cfg, () => 60_001, async () => {}); assert.equal(f.state().failures, 0);
});
test('cooldown candidate restores primary only after actual send success', async () => {
  const options = { failure: 'safe' }; const f = fixture(options);
  await assert.rejects(f.run()); await f.run();
  options.failure = 'unknown'; await assert.rejects(f.run(config, () => 60_001));
  assert.equal(f.state().active, 'gowa');
  options.failure = null; await f.run(config, () => 120_002);
  assert.equal(f.state().active, 'fonnte');
});
test('concurrent sender excluded; failed storage cannot authorize backup', async () => {
  const f = fixture(); let unblock; const waiting = new Promise((resolve) => { unblock = resolve; });
  const first = f.run(config, () => 0, async () => waiting);
  await new Promise((resolve) => setImmediate(resolve));
  await assert.rejects(f.run(), /busy/); unblock(); await first;
  const broken = fixture({ failure: 'safe', writeFail: true });
  await assert.rejects(broken.run(), /storage/); assert.deepEqual(broken.calls, ['fonnte']);
  const read = fixture({ readFail: true }); await assert.rejects(read.run()); assert.deepEqual(read.calls, []);
  await fixture({ writeFail: true }).run(); // Accepted send stays accepted even if bookkeeping fails.
});
test('GOWA keeps base path, authentication, device and forbids redirects', () => {
  const c = { baseUrl: config.gowaBaseUrl, username: 'api', password: 'secret', deviceId: 'device / 1' };
  const status = createGowaStatusRequest(c);
  assert.equal(status.url.href, 'https://example.com/proxy/devices/device%20%2F%201/status');
  assert.equal(status.init.headers.Authorization, 'Basic YXBpOnNlY3JldA==');
  assert.equal(status.init.redirect, 'error');
  assert.equal(createGowaTextRequest('+628123456789', 'hello', c).url.href, 'https://example.com/proxy/send/message');
  const keyed = { baseUrl: c.baseUrl, deviceApiKey: 'device-key', deviceId: c.deviceId };
  assert.equal(createGowaStatusRequest(keyed).init.headers.Authorization, 'Bearer device-key');
  assert.equal(createGowaTextRequest('+628123456789', 'hello', keyed).init.headers.Authorization, 'Bearer device-key');
  assert.throws(() => validateWhatsAppProvider('gowa', { ...config, gowaDeviceApiKey: 'invalid key' }));
});
test('strict send contract: only explicit acceptance succeeds; safe statuses narrowly classified', async () => {
  for (const [status, body, kind] of [
    [200, null, 'unknown'], [200, {}, 'unknown'], [200, { code: 'SUCCESS' }, 'unknown'],
    [200, { code: 'SUCCESS', results: { message_id: 'id' } }, null],
    [401, {}, 'safe'], [403, {}, 'safe'], [429, {}, 'safe'], [400, {}, 'rejected'], [408, {}, 'unknown'], [500, {}, 'unknown'],
  ]) {
    const transport = async (_url, init) => { assert.equal(init.redirect, 'error'); return Response.json(body, { status }); };
    const promise = sendWithProvider('gowa', config, '+628123456789', 'hello', transport);
    if (kind) await assert.rejects(promise, (e) => e.kind === kind); else await promise;
  }
  for (const transport of [async () => { throw new TypeError('network'); }, async () => new Response('not json'), async () => { throw new DOMException('timeout', 'TimeoutError'); }]) {
    await assert.rejects(sendWithProvider('gowa', config, '+628123456789', 'hello', transport), (e) => e.kind === 'unknown');
  }
});
test('OpenWA requires its acceptance shape, permits empty message IDs, and rejects explicit failures', async () => {
  const cfg = {
    ...config,
    provider: 'openwa',
    openwaApiUrl: 'https://openwa.example',
    openwaApiKey: 'key',
    openwaSessionId: 'session-1',
  };
  for (const messageId of ['message-1', '']) {
    await sendWithProvider('openwa', cfg, '+628123456789', 'hello', async () => Response.json({ messageId, timestamp: 1730000000 }));
  }
  for (const body of [{}, { status: 'success' }, { messageId: 'message-1' }, null, [], 'ok', { messageId: null, timestamp: 123 }, { messageId: '', timestamp: '123' }]) {
    await assert.rejects(sendWithProvider('openwa', cfg, '+628123456789', 'hello', async () => Response.json(body)), (error) => error.kind === 'unknown');
  }
  for (const body of [{}, { message: 'send interrupted' }, { code: 'OTHER_CONFLICT' }]) {
    await assert.rejects(sendWithProvider('openwa', cfg, '+628123456789', 'hello', async () => Response.json(body, { status: 409 })), (error) => error.kind === 'unknown');
  }
  await assert.rejects(
    sendWithProvider('openwa', cfg, '+628123456789', 'hello', async () => Response.json({ code: 'ENGINE_PAGE_RELOADING' }, { status: 409 })),
    (error) => error.kind === 'safe',
  );
  for (const body of [{ status: false }, { success: false }]) {
    await assert.rejects(
      sendWithProvider('openwa', cfg, '+628123456789', 'hello', async () => Response.json(body)),
      (error) => error.kind === 'rejected',
    );
  }
});
test('status requires authenticated connected and logged in device; other providers configuration only', async () => {
  let calls = 0;
  const fetcher = async (_url, init) => { calls++; assert.equal(init.method, 'GET'); assert.equal(init.headers['X-Device-Id'], 'device'); return Response.json({ code: 'SUCCESS', results: { is_connected: true, is_logged_in: true } }); };
  assert.deepEqual(await testWhatsAppConnection('gowa', config, fetcher), { connected: true, scope: 'device' });
  assert.deepEqual(await testWhatsAppConnection('fonnte', config, fetcher), { connected: null, scope: 'configuration' });
  assert.equal(calls, 1);
  assert.equal((await testWhatsAppConnection('gowa', config, async () => Response.json({ code: 'SUCCESS', results: { is_connected: true } }))).connected, false);
});
test('rejects incomplete backup, header injection, unsafe URL and Basic username', async () => {
  for (const patch of [{ gowaPassword: '' }, { gowaUsername: 'a:b' }, { gowaDeviceId: 'a\r\nb' }, { gowaDeviceId: '..' }, { gowaBaseUrl: 'http://public.example' }, { gowaBaseUrl: 'https://example.com/?secret=x' }]) {
    assert.throws(() => validateWhatsAppProvider('gowa', { ...config, ...patch }));
  }
  const f = fixture(); await assert.rejects(f.run({ ...config, gowaPassword: '' })); assert.equal(f.calls.length, 0);
});

test('OpenWA authenticated live session probe rejects stale, restricted and unsupported states', async () => {
  const cfg = { ...config, openwaApiUrl: 'https://openwa.example/proxy', openwaApiKey: 'key', openwaSessionId: 'session-1' };
  const healthy = { id: 'session-1', status: 'ready', engineLoaded: true, restriction: null };
  for (const [body, expected] of [[healthy, true], [{ ...healthy, engineLoaded: false }, false], [{ ...healthy, status: 'disconnected' }, false], [{ ...healthy, restriction: { kind: 'reachout_timelock' } }, false], [{ status: 'ready' }, false], [{ ...healthy, id: 'other' }, false]]) {
    const result = await testWhatsAppConnection('openwa', cfg, async (url, init) => {
      assert.equal(url.href, 'https://openwa.example/proxy/api/sessions/session-1');
      assert.equal(init.headers['X-API-Key'], 'key'); assert.equal(init.method, 'GET'); assert.equal(init.redirect, 'error');
      return Response.json(body);
    });
    assert.equal(result.connected, expected);
  }
  assert.equal((await testWhatsAppConnection('openwa', cfg, async () => Response.json({}, { status: 401 }))).connected, false);
});
test('OpenWA failback checks session before primary candidate; unhealthy keeps backup', async () => {
  const cfg = { ...config, provider: 'openwa', backupProvider: 'fonnte', openwaApiUrl: 'https://openwa.example', openwaApiKey: 'key', openwaSessionId: 'session-1' };
  let state = { active: 'fonnte', failures: 2, probeAfter: 0 };
  const store = { acquire: async () => ({ ...state }), save: async (s) => { state = { ...s }; }, release: async () => {} };
  const sent = []; let healthy = false;
  const run = (now) => deliverWhatsApp(cfg, '+628123456789', 'hello', store, async (provider) => { sent.push(provider); }, async () => ({ connected: healthy }), () => now);
  await run(1); assert.deepEqual(sent, ['fonnte']); assert.equal(state.active, 'fonnte');
  healthy = true; await run(60_002); assert.deepEqual(sent, ['fonnte', 'openwa']); assert.equal(state.active, 'openwa');
});
