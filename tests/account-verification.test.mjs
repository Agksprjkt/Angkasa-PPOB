import assert from 'node:assert/strict';
import test from 'node:test';
import { hasVerifiedAccountContact } from '../src/lib/account-verification.ts';

test('a verified email or verified WhatsApp number is sufficient', () => {
  assert.equal(hasVerifiedAccountContact({ emailVerified: true, phoneNumberVerified: false }), true);
  assert.equal(hasVerifiedAccountContact({ emailVerified: false, phoneNumberVerified: true }), true);
});

test('unverified contact methods are not sufficient', () => {
  assert.equal(hasVerifiedAccountContact({ emailVerified: false, phoneNumberVerified: false }), false);
});
