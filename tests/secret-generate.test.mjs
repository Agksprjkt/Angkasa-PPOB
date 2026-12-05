import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

import {
  digiflazzWebhookSecretMaxLength,
  generateSecret,
  generateSecretFor,
  generateWebhookSecret,
  isSecretTarget,
  isStoredSecretTarget,
  isStrongSecret,
  secretTargets,
  webhookSecretProblem,
} from '../src/lib/secret-generate.ts';

test('a generated secret is URL-safe and long enough', () => {
  const secret = generateSecret(randomBytes);
  assert.match(secret, /^[A-Za-z0-9_-]+$/);
  assert.equal(secret.length, 43);
  assert.equal(isStrongSecret(secret), true);
});

test('webhook secrets are hex so the vendor panel accepts them', () => {
  // Digiflazz reports base64url's `-` as "secret maksimal 100 karakter", so a
  // webhook secret must be alphanumeric only.
  const secret = generateWebhookSecret(randomBytes);
  assert.match(secret, /^[A-Za-z0-9]+$/);
  assert.equal(secret.length, 64);
  assert.equal(isStrongSecret(secret), true);
  assert.equal(webhookSecretProblem('digiflazzWebhookSecret', secret), null);
  assert.equal(generateSecretFor('digiflazzWebhookSecret', randomBytes).length, 64);
  assert.equal(generateSecretFor('tokovoucherWebhookSecret', randomBytes).length, 64);
  assert.equal(generateSecretFor('listenerWebhookSecret', randomBytes).length, 64);
  // Non-webhook secrets keep the shorter base64url form.
  assert.equal(generateSecretFor('frontendApiSecret', randomBytes).length, 43);
  assert.equal(generateSecretFor('betterAuthSecret', randomBytes).length, 43);
});

test('two generations never collide', () => {
  const first = generateSecret(randomBytes);
  const second = generateSecret(randomBytes);
  assert.notEqual(first, second);
});

test('only known targets are accepted', () => {
  for (const target of secretTargets) {
    assert.equal(isSecretTarget(target), true);
  }
  assert.equal(isSecretTarget('unknown'), false);
  assert.equal(isSecretTarget(null), false);
  assert.equal(isSecretTarget(42), false);
});

test('the auth secret is never stored by the dashboard', () => {
  assert.equal(isStoredSecretTarget('betterAuthSecret'), false);
  assert.equal(isStoredSecretTarget('digiflazzWebhookSecret'), true);
  assert.equal(isStoredSecretTarget('tokovoucherWebhookSecret'), true);
  assert.equal(isStoredSecretTarget('listenerWebhookSecret'), true);
  assert.equal(isStoredSecretTarget('frontendApiSecret'), true);
});

test('a short value is rejected as weak', () => {
  assert.equal(isStrongSecret('short'), false);
  assert.equal(isStrongSecret('x'.repeat(32)), true);
});

test('the digiflazz webhook secret is bounded by the member panel limit', () => {
  assert.equal(digiflazzWebhookSecretMaxLength, 100);
  assert.equal(webhookSecretProblem('digiflazzWebhookSecret', 'x'.repeat(15)), 'TOO_SHORT');
  assert.equal(webhookSecretProblem('digiflazzWebhookSecret', 'x'.repeat(16)), null);
  assert.equal(webhookSecretProblem('digiflazzWebhookSecret', 'x'.repeat(100)), null);
  assert.equal(webhookSecretProblem('digiflazzWebhookSecret', 'x'.repeat(101)), 'TOO_LONG');
  // base64url's separators are what the panel actually refuses, reported as a
  // length error; catching it here names the real cause.
  assert.equal(webhookSecretProblem('digiflazzWebhookSecret', 'YvArLcm-OfZWkwiLysh2GjPFyGTp5dCvgiPmhBARcXk'), 'INVALID_CHARACTERS');
  assert.equal(webhookSecretProblem('digiflazzWebhookSecret', 'abc_defghijklmnopq'), 'INVALID_CHARACTERS');
  // TokoVoucher has no documented upper bound, so only the minimum applies.
  assert.equal(webhookSecretProblem('tokovoucherWebhookSecret', 'x'.repeat(16)), null);
  assert.equal(webhookSecretProblem('tokovoucherWebhookSecret', 'x'.repeat(200)), null);
});

test('a generated webhook secret always fits the digiflazz panel', () => {
  // The panel refuses base64url, so the check must be run against what Generate
  // actually produces for a webhook target.
  const secret = generateSecretFor('digiflazzWebhookSecret', randomBytes);
  assert.equal(webhookSecretProblem('digiflazzWebhookSecret', secret), null);
});
