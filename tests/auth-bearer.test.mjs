import assert from 'node:assert/strict';
import test from 'node:test';
import { betterAuth } from 'better-auth';
import { bearer } from 'better-auth/plugins/bearer';
import { memoryAdapter } from 'better-auth/adapters/memory';

const baseURL = 'https://angkasapay.store';

// One shared store so both instances see the same session rows; only the plugin
// list differs, which is what the assertions turn on.
const db = { user: [], session: [], account: [], verification: [] };

function createAuth(plugins) {
  return betterAuth({
    secret: 'test-only-secret-with-at-least-thirty-two-characters',
    baseURL,
    advanced: { trustedProxyHeaders: false, useSecureCookies: true },
    database: memoryAdapter(db),
    emailAndPassword: { enabled: true },
    plugins,
  });
}

async function signUp(auth, email) {
  const response = await auth.handler(new Request(`${baseURL}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseURL },
    body: JSON.stringify({
      email,
      password: 'correct-horse-battery',
      name: 'Native Client',
    }),
  }));
  assert.equal(response.status, 200);
  // The bearer plugin mirrors the session cookie into an exposed header so a
  // native client can keep the token without a cookie jar.
  return response.headers.get('set-auth-token');
}

async function sessionFor(auth, token) {
  const response = await auth.handler(new Request(`${baseURL}/api/auth/get-session`, {
    headers: { authorization: `Bearer ${token}` },
  }));
  return response.json();
}

test('bearer plugin authenticates a native client without cookies', async () => {
  const token = await signUp(createAuth([bearer()]), 'bearer@example.test');
  assert.ok(token, 'sign-up must expose set-auth-token');

  const session = await sessionFor(createAuth([bearer()]), token);
  assert.equal(session?.user?.email, 'bearer@example.test');
});

test('without the bearer plugin the Authorization header is ignored', async () => {
  const token = await signUp(createAuth([bearer()]), 'cookie-only@example.test');
  assert.equal(await sessionFor(createAuth([]), token), null);
});
