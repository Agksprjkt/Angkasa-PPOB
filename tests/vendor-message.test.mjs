import assert from 'node:assert/strict';
import test from 'node:test';

import {
  redactVendorMessage,
  redactVendorResponse,
} from '../src/lib/vendor-message.ts';

// The exact string Digiflazz returned for PAY-MPEAYVLH. HRG is our cost price,
// SALDO is the provider wallet, KP is the customer code: none may reach a buyer.
const realFailure = 'TRXID:T261202LQBQ002537. REFID:PAY-MPEAYVLH. GAGAL, '
  + 'TX77327726/T261202LQBQ002537. HRG:5. SALDO:95. KP:PLNTOKEN.123123244 '
  + 'TGL:2026-12-02 06:42:39 (kode gagal)';

test('a real provider failure keeps only the ids, status and date', () => {
  const message = redactVendorMessage(realFailure);
  assert.match(message, /TRXID: T261202LQBQ002537/);
  assert.match(message, /REFID: PAY-MPEAYVLH/);
  assert.match(message, /STATUS: GAGAL/);
  assert.match(message, /TGL: 2026-12-02 06:42:39/);
  assert.doesNotMatch(message, /HRG/);
  assert.doesNotMatch(message, /SALDO/);
  assert.doesNotMatch(message, /KP:/);
  assert.doesNotMatch(message, /PLNTOKEN/);
  assert.doesNotMatch(message, /TX77327726/);
  assert.doesNotMatch(message, /kode gagal/);
});

test('a free-text provider error is kept because it is the whole answer', () => {
  assert.equal(
    redactVendorMessage('Tujuan tidak ditemukan atau sedang gangguan.'),
    'Tujuan tidak ditemukan atau sedang gangguan.',
  );
});

test('free text that embeds bookkeeping keeps only the status word', () => {
  const message = redactVendorMessage('Gagal, HRG:5 SALDO:95');
  assert.equal(message, 'STATUS: GAGAL');
  assert.doesNotMatch(message, /HRG|SALDO/);
});

test('unknown keys are denied by default', () => {
  const message = redactVendorMessage('TRXID:abc. INTERNALMARGIN:1200. STATUS:SUKSES');
  assert.match(message, /TRXID: abc/);
  assert.doesNotMatch(message, /INTERNALMARGIN/);
  assert.doesNotMatch(message, /1200/);
});

test('blank and missing messages produce an empty string', () => {
  assert.equal(redactVendorMessage(''), '');
  assert.equal(redactVendorMessage('   '), '');
  assert.equal(redactVendorMessage(null), '');
  assert.equal(redactVendorMessage(undefined), '');
});

test('a long message is truncated with an ellipsis', () => {
  const message = redactVendorMessage(`STATUS:${'x'.repeat(400)}`, 40);
  assert.equal(message.length, 41);
  assert.ok(message.endsWith('…'));
});

test('the buyer view never carries reconciliation or retry history', () => {  const redacted = redactVendorResponse({
    code: 'GAGAL',
    message: realFailure,
    rc: 'GAGAL',
    rawTime: '2026-12-02T06:42:39.000Z',
    reconciliation: { buyerSkuCode: 'PLNTOKEN', customerNo: '123123244' },
    retryHistory: [{
      referenceId: 'PAY-OLD',
      attemptedAt: '2026-12-02T06:00:00.000Z',
      status: 'failed',
      adminId: 'admin-1',
    }],
  });
  assert.deepEqual(Object.keys(redacted ?? {}).sort(), ['code', 'message', 'rawTime', 'rc', 'trxId']);
  assert.equal(redacted?.trxId, 'T261202LQBQ002537');
  assert.doesNotMatch(redacted?.message ?? '', /HRG|SALDO|PLNTOKEN/);
});

test('the provider transaction id survives redaction so a buyer can quote it', () => {
  const redacted = redactVendorResponse({
    code: '00',
    message: 'Transaksi Sukses',
    rc: '00',
    rawTime: '2026-12-02T06:42:39.000Z',
    trxId: 'T261202LQBQ002537',
  });
  assert.equal(redacted?.trxId, 'T261202LQBQ002537');
  // Nothing is invented when the provider never sent an id.
  assert.equal(
    redactVendorResponse({ code: '00', message: 'ok', rc: '00', rawTime: '' })?.trxId,
    undefined,
  );
});

test('a missing response stays undefined so the field can be omitted', () => {
  assert.equal(redactVendorResponse(null), undefined);
  assert.equal(redactVendorResponse(undefined), undefined);
});
