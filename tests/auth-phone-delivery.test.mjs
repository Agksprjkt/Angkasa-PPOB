import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { phoneNumber } from 'better-auth/plugins';
import { bearer } from 'better-auth/plugins/bearer';
import { randomInt, randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sqliteTable, integer } from 'drizzle-orm/sqlite-core';
import { eq, sql } from 'drizzle-orm';
import { formatAccountId } from '../src/lib/server/account-id.ts';
import { isWhatsAppDeliveryUnconfirmed, WhatsAppDeliveryError } from '../src/lib/server/whatsapp-delivery.ts';

const phone = '+628123456789';
const source = await readFile(new URL('../src/lib/server/auth.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source.slice(source.indexOf('const createAuth ='), source.indexOf('type AuthInstance')) + '\nexports.createAuth = createAuth;', { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
async function fixture(t, kind) {
  const client = createClient({ url: ':memory:' });
  t.after(() => client.close());
  const counterDb = drizzle(client);
  const accountIdCounter = sqliteTable('account_id_counter', { id: integer('id'), nextValue: integer('next_value') });
  await client.executeMultiple('CREATE TABLE account_id_counter (id integer PRIMARY KEY, next_value integer NOT NULL); INSERT INTO account_id_counter VALUES (1, 1);');
  const testOrigin = `https://${randomUUID()}.example.test`;
  const testPhone = `+628${randomInt(10000000, 99999999)}`;
  const db = { user: [], session: [], account: [], verification: [] };
  const sent = [];
  const send = async (phoneNumber, code) => {
    assert.ok(db.verification.some((row) => row.value.startsWith(code)), 'OTP stored before sending');
    sent.push({ phoneNumber, code });
    if (kind) throw new WhatsAppDeliveryError(kind);
  };
  const deps = {
    betterAuth, phoneNumber, bearer, randomInt, randomUUID, isWhatsAppDeliveryUnconfirmed,
    getAuthSettings: () => ({ baseUrl: testOrigin, trustedOrigins: [] }),
    getGoogleOAuthSettings: () => ({}), getTurnstileSettings: () => ({}),
    resolveTrustedOrigins: () => [testOrigin], DEFAULT_STORE_NAME: 'Test',
    syntheticEmailForPhone: () => 'phone@example.test',
    sendWhatsAppOtp: send, sendWhatsAppRecoveryOtp: (_purpose, phoneNumber, code) => send(phoneNumber, code),
    drizzleAdapter: () => memoryAdapter(db), getDatabase: () => counterDb, accountIdCounter, sql, eq, formatAccountId, databaseMode: 'sqlite',
    accounts: {}, sessions: {}, users: {}, verifications: {}, sendEmail: async () => {},
  };
  const exports = {};
  new Function('exports', ...Object.keys(deps), compiled)(exports, ...Object.values(deps));
  const auth = exports.createAuth('test-only-secret-with-at-least-thirty-two-characters');
  const request = (path, body) => auth.handler(new Request(`${testOrigin}/api/auth/${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: testOrigin }, body: JSON.stringify(body),
  }));
  return { db, sent, request, phone: testPhone };
}

test('actual registration OTP callback keeps unknown delivery verifiable without resend', async (t) => {
  for (const kind of [undefined, 'unknown']) {
    const f = await fixture(t, kind);
    assert.equal((await f.request('phone-number/send-otp', { phoneNumber: f.phone })).status, 200);
    assert.equal(f.sent.length, 1);
    const result = await f.request('phone-number/verify', { phoneNumber: f.phone, code: f.sent[0].code });
    assert.equal(result.status, 200);
    assert.equal(f.db.user[0].phoneNumberVerified, true);
    assert.equal(f.db.user[0].publicId, 'AP001');
    assert.equal(f.sent.length, 1);
  }
});

test('actual native reset callback keeps unknown delivery resettable without resend', async (t) => {
  const f = await fixture(t, 'unknown');
  assert.equal((await f.request('sign-up/email', { name: 'Test', email: 'test@example.test', password: 'old-password-123' })).status, 200);
  Object.assign(f.db.user[0], { phoneNumber: f.phone, phoneNumberVerified: true });
  assert.equal((await f.request('phone-number/request-password-reset', { phoneNumber: f.phone })).status, 200);
  assert.equal(f.sent.length, 1);
  assert.equal((await f.request('phone-number/reset-password', { phoneNumber: f.phone, otp: f.sent[0].code, newPassword: 'new-password-456' })).status, 200);
  assert.equal(f.sent.length, 1);
});

test('registration UI opens code entry after processed request and does not promise delivery', async () => {
  const ui = await readFile(new URL('../src/components/AuthModal.tsx', import.meta.url), 'utf8');
  const body = ui.slice(ui.indexOf('  const requestRegistrationOtp ='), ui.indexOf('  const handleRegister ='));
  const compiled = ts.transpileModule(body + '\nexports.request = requestRegistrationOtp;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const state = {}; let error;
  const deps = { authClient: { phoneNumber: { sendOtp: async () => ({ error }) } }, getErrorMessage: (e) => e.message,
    setVerifiedPhone: (v) => { state.phone = v; }, setOtpSent: (v) => { state.open = v; }, setVerificationCode: (v) => { state.code = v; } };
  const exports = {};
  new Function('exports', ...Object.keys(deps), compiled)(exports, ...Object.values(deps));
  await exports.request(phone, { headers: {} });
  assert.deepEqual(state, { phone, open: true, code: '' });
  error = { message: 'rejected' }; state.open = false;
  await assert.rejects(exports.request(phone, { headers: {} }), /rejected/);
  assert.equal(state.open, false);
  assert.match(ui, /penerimaan WhatsApp belum dapat dipastikan/);
  assert.doesNotMatch(ui, /Masukkan kode 6 digit yang dikirim/);
});
