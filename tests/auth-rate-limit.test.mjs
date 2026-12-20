import assert from 'node:assert/strict';
import test from 'node:test';

import {
  authEndpointPath,
  authLimitKey,
  authLimitRuleFor,
} from '../src/lib/server/auth-rate-limit.ts';

test('the auth path is read below /api/auth', () => {
  assert.equal(authEndpointPath('/api/auth/sign-in/phone-number'), '/sign-in/phone-number');
  assert.equal(authEndpointPath('/api/auth/phone-number/send-otp'), '/phone-number/send-otp');
  assert.equal(authEndpointPath('/api/auth'), '/');
  assert.equal(authEndpointPath('/cek-pesanan'), null);
});

test('sign-in is limited per IP', () => {
  const rule = authLimitRuleFor('/api/auth/sign-in/phone-number');
  assert.deepEqual(rule?.rule, { max: 10, windowMs: 300_000 });
});

test('verification email and email change are rate limited to three per thirty minutes', () => {
  const expected = { max: 3, windowMs: 1_800_000 };
  assert.deepEqual(authLimitRuleFor('/api/auth/send-verification-email')?.rule, expected);
  assert.deepEqual(authLimitRuleFor('/api/auth/change-email')?.rule, expected);
  assert.equal(authLimitRuleFor('/api/auth/send-verification-email/extra')?.rule.max, 3);
});

test('social sign-in and explicit account linking are rate limited', () => {
  assert.deepEqual(
    authLimitRuleFor('/api/auth/sign-in/social')?.rule,
    { max: 10, windowMs: 300_000 },
  );
  assert.deepEqual(
    authLimitRuleFor('/api/auth/link-social')?.rule,
    { max: 5, windowMs: 600_000 },
  );
});

test('OTP sending is the tightest rule because it costs money', () => {
  const send = authLimitRuleFor('/api/auth/phone-number/send-otp');
  const verify = authLimitRuleFor('/api/auth/phone-number/verify');
  assert.equal(send?.rule.max, 3);
  assert.equal(send?.rule.windowMs, 600_000);
  assert.ok((verify?.rule.max ?? 0) > (send?.rule.max ?? 0));
});

test('a plugin suffix still matches its rule', () => {
  const rule = authLimitRuleFor('/api/auth/sign-in/phone-number/extra');
  assert.equal(rule?.path, '/sign-in/phone-number');
});

test('unlisted endpoints are not limited here', () => {
  assert.equal(authLimitRuleFor('/api/auth/get-session'), null);
  assert.equal(authLimitRuleFor('/api/auth/sign-out'), null);
});

test('the limit key separates endpoints and clients', () => {
  const first = authLimitKey('/api/auth/sign-in/phone-number', '1.2.3.4');
  const second = authLimitKey('/api/auth/sign-in/phone-number', '5.6.7.8');
  const other = authLimitKey('/api/auth/phone-number/send-otp', '1.2.3.4');
  assert.equal(first, 'ppob:rate:auth:/sign-in/phone-number:1.2.3.4');
  assert.notEqual(first, second);
  assert.notEqual(first, other);
});
