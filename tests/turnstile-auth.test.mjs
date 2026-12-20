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

test('Turnstile is enforced only for login, social login, and registration', () => {
  for (const endpoint of [
    "'/sign-in/email'",
    "'/sign-in/phone-number'",
    "'/sign-in/social'",
    "'/sign-up/email'",
  ]) assert.ok(authSource.includes(endpoint), `missing protected endpoint ${endpoint}`);
  const endpoints = authSource.match(/endpoints: \[([\s\S]*?)\]/)?.[1] ?? '';
  assert.doesNotMatch(endpoints, /'\/phone-number\/send-otp'/, 'WhatsApp OTP must not require Turnstile');
  assert.match(authSource, /expectedAction: 'auth'/);
  assert.match(authSource, /allowedHostnames: turnstile\.allowedHostnames/);
});

test('auth UI attaches one-use response headers and never sends tokens on OTP verification', () => {
  assert.match(widgetSource, /headers\['x-captcha-response'\] = turnstileToken/);
  assert.match(widgetSource, /captchaRequestOptions\(\)/);
  assert.match(widgetSource, /authClient\.phoneNumber\.verify\(/);
  assert.doesNotMatch(authClientSource, /turnstile|x-captcha-response/);
});

test('registration sends WhatsApp OTP without requiring a Turnstile token', () => {
  const registrationFlow = widgetSource.slice(
    widgetSource.indexOf('const handleRegister'),
    widgetSource.indexOf('const sendRegistrationOtp'),
  );
  const otpFlow = widgetSource.slice(
    widgetSource.indexOf('const sendRegistrationOtp'),
    widgetSource.indexOf('const handleOpenChange'),
  );

  assert.match(registrationFlow, /setRegistrationCreated\(true\)/);
  assert.doesNotMatch(registrationFlow, /requestRegistrationOtp\(/);
  assert.match(otpFlow, /requestRegistrationOtp\(toInternationalPhoneNumber\(regPhone\), \{ headers: \{\} \}\)/);
  assert.equal((widgetSource.match(/id="auth-turnstile-widget"/g) ?? []).length, 3, 'each challenge-using form renders its own widget');
});

test('Turnstile widget sits before primary login and registration actions', () => {
  const loginForm = widgetSource.slice(
    widgetSource.indexOf('<form onSubmit={handleLoginSubmit}'),
    widgetSource.indexOf('</form>', widgetSource.indexOf('<form onSubmit={handleLoginSubmit}')),
  );
  const registerForm = widgetSource.slice(
    widgetSource.indexOf('<form onSubmit={handleRegister}'),
    widgetSource.indexOf('</form>', widgetSource.indexOf('<form onSubmit={handleRegister}')),
  );
  const widgetPosition = (form) => form.indexOf('id="auth-turnstile-widget"');
  const submitPosition = (form) => form.indexOf('type="submit"');

  assert.ok(widgetPosition(loginForm) > -1 && widgetPosition(loginForm) < submitPosition(loginForm));
  assert.ok(widgetPosition(registerForm) > -1 && widgetPosition(registerForm) < submitPosition(registerForm));
  assert.match(widgetSource, /requestRegistrationOtp\(toInternationalPhoneNumber\(regPhone\), \{ headers: \{\} \}\)/);
});

test('Turnstile loader reuses the API when it has already loaded', () => {
  assert.match(widgetSource, /function loadTurnstileApi\(\) \{\s*if \(window\.turnstile\) return Promise\.resolve\(\);/);
});

test('no Turnstile site key prevents widget errors and challenge gating', () => {
  const inactiveGuard = widgetSource.match(/if \(!open \|\| !turnstileSiteKey \|\| !\['login', 'register'\]\.includes\(activeTab\)\) \{([\s\S]*?)\n    \}/);
  assert.ok(inactiveGuard, 'missing inactive Turnstile guard');
  assert.match(inactiveGuard[1], /setTurnstileError\(''\)/);
  assert.match(widgetSource, /if \(turnstileSiteKey && \(!turnstileToken \|\| !turnstileWidgetId\.current\)\)/);
  assert.match(widgetSource, /setTurnstileSiteKey\(''\);\s*setTurnstileToken\(''\);\s*setTurnstileError\(''\);/);
});

test('system config parser keeps auth defaults when optional captcha is not configured', () => {
  const parsed = parseSystemConfig({ auth: { baseUrl: 'https://shop.example.test' } });
  assert.equal(parsed.auth.baseUrl, 'https://shop.example.test');
  assert.equal(parseSystemConfig({}).auth.baseUrl, 'http://localhost:3000');
});
