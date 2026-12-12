import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseSystemConfig } from '../src/lib/system-config-core.ts';

const authSource = await readFile(new URL('../src/lib/server/auth.ts', import.meta.url), 'utf8');
const widgetSource = await readFile(new URL('../src/components/AuthModal.tsx', import.meta.url), 'utf8');
const authClientSource = await readFile(new URL('../src/lib/auth-client.ts', import.meta.url), 'utf8');

test('Turnstile server config is disabled unless both keys exist', () => {
  const source = authSource.match(/turnstile\.siteKey && turnstile\.secretKey/);
  assert.ok(source, 'captcha plugin must require both site and secret keys');
  assert.match(authSource, /fail|captcha\(/i);
});

test('Turnstile is enforced for login, social login, registration, and registration OTP', () => {
  for (const endpoint of [
    "'/sign-in/email'",
    "'/sign-in/phone-number'",
    "'/sign-in/social'",
    "'/sign-up/email'",
    "'/phone-number/send-otp'",
  ]) assert.ok(authSource.includes(endpoint), `missing protected endpoint ${endpoint}`);
  assert.match(authSource, /expectedAction: 'auth'/);
  assert.match(authSource, /allowedHostnames: turnstile\.allowedHostnames/);
});

test('auth UI attaches one-use response headers and never sends tokens on OTP verification', () => {
  assert.match(widgetSource, /headers\['x-captcha-response'\] = turnstileToken/);
  assert.match(widgetSource, /captchaRequestOptions\(\)/);
  assert.match(widgetSource, /authClient\.phoneNumber\.verify\(/);
  assert.doesNotMatch(authClientSource, /turnstile|x-captcha-response/);
});

test('system config parser keeps auth defaults when optional captcha is not configured', () => {
  const parsed = parseSystemConfig({ auth: { baseUrl: 'https://shop.example.test' } });
  assert.equal(parsed.auth.baseUrl, 'https://shop.example.test');
  assert.equal(parseSystemConfig({}).auth.baseUrl, 'http://localhost:3000');
});
