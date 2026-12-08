import assert from 'node:assert/strict';
import test from 'node:test';
import { sendResendEmail } from '../src/lib/resend-email-core.ts';

test('Resend receives the configured sender and reset message', async () => {
  let request;
  await sendResendEmail(
    { resendApiKey: 'test-key', fromAddress: 'Angkasa <auth@example.com>' },
    { to: 'buyer@example.com', subject: 'Reset password', text: 'Open this link.' },
    async (url, init) => {
      request = { url, init };
      return new Response(null, { status: 200 });
    },
  );

  assert.equal(request.url, 'https://api.resend.com/emails');
  assert.equal(request.init.headers.Authorization, 'Bearer test-key');
  assert.deepEqual(JSON.parse(request.init.body), {
    from: 'Angkasa <auth@example.com>',
    to: ['buyer@example.com'],
    subject: 'Reset password',
    text: 'Open this link.',
  });
});

test('Resend failures are surfaced without exposing credentials', async () => {
  await assert.rejects(
    sendResendEmail(
      { resendApiKey: 'secret-key', fromAddress: 'auth@example.com' },
      { to: 'buyer@example.com', subject: 'Reset', text: 'Link' },
      async () => new Response(null, { status: 401 }),
    ),
    (error) => {
      assert.equal(error.message, 'RESEND_EMAIL_SEND_FAILED_401');
      assert.equal(error.message.includes('secret-key'), false);
      return true;
    },
  );
});

test('email delivery requires both a Resend API key and sender address', async () => {
  await assert.rejects(
    sendResendEmail(
      { resendApiKey: '', fromAddress: 'auth@example.com' },
      { to: 'buyer@example.com', subject: 'Reset', text: 'Link' },
      async () => {
        throw new Error('fetch must not run when configuration is incomplete');
      },
    ),
    { message: 'EMAIL_DELIVERY_NOT_CONFIGURED' },
  );
});
