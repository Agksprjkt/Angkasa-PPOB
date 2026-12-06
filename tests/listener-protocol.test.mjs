import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readListenerWebhook, verifyListenerWebhook } from '../src/lib/listener-webhook.ts';
import {
  isListenerApiKey,
  isListenerInvoiceId,
  parseListenerAccounts,
  parseListenerPayment,
} from '../src/lib/listener-protocol.ts';

const accountId = 'account-test';
const account = { id: accountId, name: 'Bank Demo', bank: 'Bank', account_number_masked: '****4321' };
const valid = { invoice_id: 'invoice-test', amount: 1250, base_amount: 1000, unique_code: 250, status: 'PENDING', payment_method: 'qris', expires_at: '2026-12-05T22:00:00.000Z', paid_at: null, qr_data_url: null, qris_payload: '000201123' };

test('API keys match configured environment and do not accept malformed IDs', () => {
  assert.equal(isListenerApiKey(`qpk_sandbox_${'a'.repeat(64)}`, 'sandbox'), true);
  assert.equal(isListenerApiKey(`qpk_live_${'a'.repeat(64)}`, 'sandbox'), false);
  assert.equal(isListenerInvoiceId('..'), false);
  assert.equal(isListenerInvoiceId('INV-7'), true);
});

test('payments validate QRIS amounts and preserve hosted snapshots', () => {
  assert.equal(parseListenerPayment(valid, 'invoice-test', 'sandbox')?.amount, 1250);
  assert.equal(parseListenerPayment({ ...valid, amount: 1200 }, 'invoice-test', 'sandbox'), null);
  assert.equal(parseListenerPayment({ ...valid, qris_payload: 'bad' }, 'invoice-test', 'sandbox'), null);
  assert.equal(parseListenerPayment({ ...valid, environment: 'production' }, 'invoice-test', 'sandbox'), null);
  assert.equal(parseListenerAccounts([account])?.[0].accountNumberMasked, '****4321');
  assert.equal(parseListenerAccounts([{ ...account, id: 'bad\nID' }]), null);
});

test('bank-transfer payments accept allocated codes while retaining legacy zero-code orders', () => {
  const transfer = {
    invoice_id: 'invoice-test',
    amount: 1123,
    base_amount: 1000,
    unique_code: 123,
    status: 'PENDING',
    payment_method: 'account',
    expires_at: '2026-12-05T22:00:00.000Z',
    paid_at: null,
    account_id: accountId,
    account_name: 'Bank Demo',
    account_bank: 'Bank',
    account_number: '1234567890',
    qr_data_url: null,
    qris_payload: null,
  };
  assert.equal(parseListenerPayment(transfer, 'invoice-test', 'sandbox')?.uniqueCode, 123);
  assert.equal(parseListenerPayment({ ...transfer, amount: 1000, unique_code: 0 }, 'invoice-test', 'sandbox')?.amount, 1000);
  assert.equal(parseListenerPayment({ ...transfer, amount: 1000 }, 'invoice-test', 'sandbox'), null);
  assert.equal(parseListenerPayment({ ...transfer, unique_code: 1000, amount: 2000 }, 'invoice-test', 'sandbox'), null);
});

test('webhooks require matching raw-body HMAC, event ID, invoice and environment', () => {
  const secret = 'fixture-listener-secret-1234567890';
  const raw = Buffer.from(JSON.stringify({ id: 'evt-1', event: 'payment.succeeded', invoice_id: 'INV-7', environment: 'sandbox', amount: 1250, payment_method: 'qris' }));
  const signature = createHmac('sha256', secret).update(raw).digest('hex');
  assert.equal(verifyListenerWebhook(raw, signature, secret), true);
  assert.equal(verifyListenerWebhook(raw, signature, `${secret}x`), false);
  assert.equal(readListenerWebhook(raw, 'evt-1')?.invoiceId, 'INV-7');
  assert.equal(readListenerWebhook(raw, 'evt-2'), null);
});

test('webhooks accept every terminal AutoMutasi event and reject unknown ones', () => {
  const base = { id: 'evt-1', invoice_id: 'INV-7', environment: 'sandbox', amount: 1250, payment_method: 'qris' };
  const read = (event) => readListenerWebhook(
    Buffer.from(JSON.stringify({ ...base, event })),
    'evt-1',
  );
  for (const event of ['payment.succeeded', 'payment.pending', 'payment.expired', 'payment.failed', 'payment.cancelled']) {
    assert.equal(read(event)?.event, event);
  }
  assert.equal(read('payment.refunded'), null);
  assert.equal(read(''), null);
});

test('the admin panel and the route handler share one webhook path', async () => {
  const { LISTENER_WEBHOOK_PATH } = await import('../src/lib/listener-webhook.ts');
  const route = readFileSync(new URL('../src/app/api/payment-gateway/callback/listener/route.ts', import.meta.url), 'utf8');
  const settings = readFileSync(new URL('../src/app/api/admin/settings/route.ts', import.meta.url), 'utf8');
  assert.equal(LISTENER_WEBHOOK_PATH, '/api/payment-gateway/callback/listener');
  // A stale URL here sends admins to a 405 and the provider never delivers.
  assert.match(settings, /webhookUrl: `\$\{webhookBaseUrl\}\$\{LISTENER_WEBHOOK_PATH\}`/);
  assert.equal(settings.includes('/api/listener/webhook'), false);
  assert.equal(route.includes("from '@/lib/listener-webhook'"), true);
});
