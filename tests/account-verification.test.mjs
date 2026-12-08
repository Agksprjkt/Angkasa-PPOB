import assert from 'node:assert/strict';
import test from 'node:test';
import { hasVerifiedAccountContact } from '../src/lib/account-verification.ts';

test('either email or WhatsApp verification is sufficient', () => {
  assert.equal(hasVerifiedAccountContact({ emailVerified: true, phoneNumberVerified: true }), true);
  assert.equal(hasVerifiedAccountContact({ emailVerified: true, phoneNumberVerified: false }), true);
  assert.equal(hasVerifiedAccountContact({ emailVerified: false, phoneNumberVerified: true }), true);
  assert.equal(hasVerifiedAccountContact({ emailVerified: false, phoneNumberVerified: false }), false);
});
