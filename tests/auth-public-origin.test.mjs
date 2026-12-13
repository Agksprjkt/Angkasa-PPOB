import assert from 'node:assert/strict';
import test from 'node:test';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { NextRequest } from 'next/server.js';
import { publicAuthRequest, resolveAuthPublicOrigin } from '../src/lib/auth-public-origin.ts';

const backend = 'https://angkasapay.store';
const frontend = 'https://shop.example.com';
const secret = 'test-proxy-secret';

test('public origin requires exact allowlist and authenticated proxy; raw forwarding ignored', async () => {
  const headers = new Headers({ 'x-ppob-auth-origin': frontend, 'x-frontend-api-secret': secret });
  assert.equal(resolveAuthPublicOrigin(headers, backend, [frontend], secret), frontend);
  assert.throws(() => resolveAuthPublicOrigin(headers, backend, [], secret));
  assert.throws(() => resolveAuthPublicOrigin(headers, backend, [frontend], 'wrong'));
  assert.equal(resolveAuthPublicOrigin(new Headers({ 'x-forwarded-host': 'evil.test' }), backend, [frontend]), backend);
  const req = publicAuthRequest(new NextRequest(`${backend}/api/auth/sign-in/social`, {
    method: 'POST', headers, body: JSON.stringify({ provider: 'google' }),
  }), frontend);
  assert.equal(new URL(req.url).origin, frontend);
  assert.equal(req.headers.get('host'), 'shop.example.com');
  assert.equal(req.headers.get('x-frontend-api-secret'), null);
  assert.deepEqual(await req.json(), { provider: 'google' });

  const sessionRequest = publicAuthRequest(new NextRequest(`${backend}/api/auth/get-session`, {
    headers,
  }), frontend);
  assert.equal(sessionRequest.method, 'GET');
  assert.equal(new URL(sessionRequest.url).origin, frontend);
  assert.equal(sessionRequest.headers.get('x-ppob-auth-origin'), null);
});

for (const origin of [frontend, backend]) {
  test(`Better Auth binds callback and signed database state at ${origin}`, async () => {
    const db = { user: [], session: [], account: [], verification: [] };
    const auth = betterAuth({
      secret: 'test-only-secret-with-at-least-thirty-two-characters',
      baseURL: { allowedHosts: ['shop.example.com', 'angkasapay.store'], fallback: backend },
      advanced: { trustedProxyHeaders: false, useSecureCookies: true },
      trustedOrigins: [frontend, backend],
      database: memoryAdapter(db),
      socialProviders: { google: { clientId: 'test-id', clientSecret: 'test-secret' } },
    });
    async function start() {
      const response = await auth.handler(publicAuthRequest(new Request(`${backend}/api/auth/sign-in/social`, {
        method: 'POST', headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'google', callbackURL: `${origin}/dashboard`, errorCallbackURL: `${origin}/error` }),
      }), origin));
      assert.equal(response.status, 200);
      const url = new URL((await response.json()).url);
      assert.equal(url.searchParams.get('redirect_uri'), `${origin}/api/auth/callback/google`);
      const cookies = response.headers.getSetCookie();
      assert.ok(cookies.some((c) => c.includes('better-auth.state=')));
      assert.ok(cookies.every((c) => !/;\s*domain=/i.test(c)));
      return { state: url.searchParams.get('state'), cookie: cookies.map(c => c.split(';')[0]).join('; ') };
    }
    async function callback(flow, cookie) {
      return auth.handler(publicAuthRequest(new Request(`${backend}/api/auth/callback/google?state=${flow.state}&error=access_denied`, {
        headers: cookie ? { cookie } : {},
      }), origin));
    }
    const valid = await start();
    const accepted = await callback(valid, valid.cookie);
    assert.equal(new URL(accepted.headers.get('location')).searchParams.get('error'), 'access_denied');
    const replay = await callback(valid, valid.cookie);
    assert.notEqual(new URL(replay.headers.get('location')).searchParams.get('error'), 'access_denied');
    const missing = await callback(await start(), '');
    assert.notEqual(new URL(missing.headers.get('location')).searchParams.get('error'), 'access_denied');
    const tampered = await start();
    const rejected = await callback(tampered, tampered.cookie + 'tampered');
    assert.notEqual(new URL(rejected.headers.get('location')).searchParams.get('error'), 'access_denied');
  });
}
