import assert from 'node:assert/strict';
import test from 'node:test';
import { createOpenWaTextRequest } from '../src/lib/server/openwa-request.ts';
import { createGowaTextRequest } from '../src/lib/server/gowa-request.ts';

test('creates an authenticated OpenWA send-text request', () => {
  const request = createOpenWaTextRequest('+628123456789', 'OTP 123456', {
    apiUrl: 'http://localhost:2785/',
    apiKey: 'secret-key',
    sessionId: 'session / one',
  });

  assert.equal(
    request.url.href,
    'http://localhost:2785/api/sessions/session%20%2F%20one/messages/send-text',
  );
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.headers['X-API-Key'], 'secret-key');
  assert.deepEqual(JSON.parse(request.init.body), {
    chatId: '628123456789@c.us',
    text: 'OTP 123456',
  });
});

test('creates authenticated GOWA request for WhatsApp text', () => {
  const request = createGowaTextRequest('+628123456789', 'OTP 123456', {
    baseUrl: 'https://gowa.example.com',
    username: 'api-user',
    password: 'secret',
    deviceId: 'ppob-wa',
  });
  assert.equal(request.url.href, 'https://gowa.example.com/send/message');
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.headers.Authorization, `Basic ${Buffer.from('api-user:secret').toString('base64')}`);
  assert.equal(request.init.headers['X-Device-Id'], 'ppob-wa');
  assert.deepEqual(JSON.parse(request.init.body), { phone: '628123456789', message: 'OTP 123456' });
});

test('rejects incomplete or unsafe GOWA configuration', () => {
  assert.throws(() => createGowaTextRequest('+628123456789', 'OTP', {}), /GOWA_BASE_URL/);
  assert.throws(() => createGowaTextRequest('628123456789', 'OTP', {
    baseUrl: 'https://user:pass@gowa.example.com', username: 'api', password: 'secret', deviceId: 'wa',
  }), /INVALID_GOWA_BASE_URL/);
  assert.throws(() => createGowaTextRequest('628123456789', 'OTP', {
    baseUrl: 'http://gowa.example.com', username: 'api', password: 'secret', deviceId: 'wa',
  }), /GOWA_HTTPS_REQUIRED/);
});

test('rejects an incomplete OpenWA configuration', () => {
  assert.throws(
    () => createOpenWaTextRequest('+628123456789', 'OTP', {}),
    /OPENWA_SESSION_ID/,
  );
});
