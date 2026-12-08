import assert from 'node:assert/strict';
import test from 'node:test';
import { hasVerifiedAccountContact } from '../src/lib/account-verification.ts';

test('both email and WhatsApp must be verified', () => {
  assert.equal(hasVerifiedAccountContact({ emailVerified: true, phoneNumberVerified: true }), true);
  assert.equal(hasVerifiedAccountContact({ emailVerified: true, phoneNumberVerified: false }), false);
  assert.equal(hasVerifiedAccountContact({ emailVerified: false, phoneNumberVerified: true }), false);
  assert.equal(hasVerifiedAccountContact({ emailVerified: false, phoneNumberVerified: false }), false);
});
