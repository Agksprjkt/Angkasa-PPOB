import assert from 'node:assert/strict';
import test from 'node:test';

import { qrImageFileName } from '../src/lib/qris-image.ts';

test('a QR file name carries the order reference so it is easy to find later', () => {
  assert.equal(qrImageFileName('pesanan', 'INV-TEST1234'), 'qris-pesanan-INV-TEST1234.png');
  assert.equal(qrImageFileName('deposit', 'a1b2c3d4'), 'qris-deposit-a1b2c3d4.png');
});

test('unsafe characters are replaced so the download cannot break the path', () => {
  assert.equal(qrImageFileName('pesanan', 'INV/12 34'), 'qris-pesanan-INV-12-34.png');
  // No slash and no ".." survives, so the name can never point outside downloads.
  const traversal = qrImageFileName('pesanan', ' ../../etc/passwd ');
  assert.equal(traversal, 'qris-pesanan-etc-passwd.png');
  assert.doesNotMatch(traversal, /[\\/]|\.\./);
  assert.equal(qrImageFileName('pesanan', 'héllo'), 'qris-pesanan-h-llo.png');
});

test('a missing reference still yields a usable name', () => {
  assert.equal(qrImageFileName('pesanan', ''), 'qris-pesanan.png');
  assert.equal(qrImageFileName('pesanan', '---'), 'qris-pesanan.png');
});

test('a very long reference is truncated', () => {
  const name = qrImageFileName('pesanan', 'A'.repeat(200));
  assert.equal(name, `qris-pesanan-${'A'.repeat(64)}.png`);
  assert.ok(name.length <= 82, name);
});
