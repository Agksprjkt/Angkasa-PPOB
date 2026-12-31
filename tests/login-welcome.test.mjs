import test from 'node:test';
import assert from 'node:assert/strict';

import { wibGreeting } from '../src/lib/login-welcome.ts';

test('uses WIB dayparts across midnight', () => {
  assert.equal(wibGreeting(new Date('2026-12-31T21:59:00Z')), 'Selamat malam');
  assert.equal(wibGreeting(new Date('2026-12-31T22:59:00Z')), 'Selamat pagi');
  assert.equal(wibGreeting(new Date('2026-12-31T04:00:00Z')), 'Selamat siang');
  assert.equal(wibGreeting(new Date('2026-12-31T08:00:00Z')), 'Selamat sore');
  assert.equal(wibGreeting(new Date('2026-12-31T11:00:00Z')), 'Selamat malam');
});
