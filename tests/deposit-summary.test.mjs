import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { formatRupiah } from '../src/lib/utils.ts';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
function load(path, dependencies = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (id) => id in dependencies ? dependencies[id] : require(id));
  return exports;
}
const { default: DepositSummary } = load('../src/components/DepositSummary.tsx', {
  '@/lib/utils': { formatRupiah },
  '@/lib/qris-image': {},
  '@/components/ui/button': { Button: 'button' },
});
const method = { bankName: 'BRI', accountNumber: '0012345678', accountHolder: 'Contoh', instructions: 'Petunjuk toko' };
function render(fields = {}, manual = method) {
  const html = renderToStaticMarkup(createElement(DepositSummary, {
    deposit: { id: 'sample', status: 'pending', type: 'bank_transfer', amount: 10000, payableAmount: 10363, ...fields },
    method: manual, whatsappLink: 'https://wa.me/00000', onError: assert.fail,
  }));
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('bank transfer shows the final total, its unique amount and the actual account', () => {
  const text = render();
  assert.match(text, /Total transfer Rp 10\.363 Salin Rp 10\.000 \+ Kode unik Rp 363/);
  assert.match(text, /BRI 0012345678 a.n. Contoh/);
  assert.match(text, /Petunjuk toko/);
  assert.match(text, /Tidak ditentukan/);
  assert.doesNotMatch(text, /sandbox|Mode uji coba|NaN/);
  assert.match(text, /Kode unik ikut masuk saldo/);
});

test('automatic transfer uses the invoice account and deadline, without adding a fictitious code', (t) => {
  const now = Date.parse('2027-01-01T09:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const text = render({ type: 'listener', listenerMethod: 'account', payableAmount: 10000,
    expiresAt: new Date(now + 3722000).toISOString(),
    listenerAccount: { bank: 'BCA', accountNumber: '00777000', name: 'Demo' },
  }, null);
  assert.match(text, /01:02:02/);
  assert.match(text, /BCA 00777000/);
  assert.doesNotMatch(text, /Kode unik|WhatsApp|0012345678|Mode uji coba/);
});

test('QRIS hides provisional and expired bills, preserves sandbox warnings and supports static QR codes', () => {
  const qr = { type: 'listener', listenerMethod: 'qris', qrCodeUrl: 'data:image/png;base64,AAAA', listenerEnvironment: 'sandbox' };
  const ready = render({ ...qr, expiresAt: new Date(Date.now() + 60000).toISOString() }, null);
  assert.match(ready, /Unduh QRIS/);
  assert.match(ready, /Saldo tidak bertambah/);
  assert.doesNotMatch(ready, /WhatsApp/);
  for (const expiresAt of [null, 'invalid', '2001-01-01T00:00:00Z']) {
    const text = render({ ...qr, expiresAt }, null);
    assert.match(text, /Jangan bayar/);
    assert.doesNotMatch(text, /10\.363|Unduh QRIS|Salin|NaN/);
  }
  const manual = render({ type: 'static_qris', payableAmount: 10005 }, { qrImageUrl: '/test.png', label: 'QRIS' });
  assert.match(manual, /Kode unik Rp 5 /);
  assert.match(manual, /Total pembayaran/);
});

test('a missing destination does not provide a copy option for the amount or claim payment is ready', () => {
  const text = render({}, null);
  assert.match(text, /Jangan bayar dulu/);
  assert.doesNotMatch(text, /Salin|Kirim bukti via WhatsApp|Kode unik ikut masuk saldo/);
});
