import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { generateVAPIDKeys } from 'web-push';
import { isValidVapidKeyPair, isValidVapidSubject } from '../src/lib/vapid-core.ts';

test('generated VAPID key pair validates and mismatched pair fails', () => {
  const keys = generateVAPIDKeys();
  assert.equal(isValidVapidKeyPair(keys.publicKey, keys.privateKey), true);
  assert.equal(isValidVapidKeyPair(keys.publicKey, generateVAPIDKeys().privateKey), false);
  assert.equal(isValidVapidKeyPair('invalid', 'invalid'), false);
});

test('VAPID subject accepts email URI and HTTPS URL only', () => {
  assert.equal(isValidVapidSubject('mailto:admin@angkasapay.store'), true);
  assert.equal(isValidVapidSubject('https://angkasapay.store/contact'), true);
  assert.equal(isValidVapidSubject('http://angkasapay.store'), false);
  assert.equal(isValidVapidSubject('mailto:not-an-email'), false);
  assert.equal(isValidVapidSubject('javascript:alert(1)'), false);
});

test('admin VAPID route is admin-only, rate-limited, validates pairs, stores keys, and never returns private key', async () => {
  const route = await readFile(new URL('../src/app/api/admin/web-push/route.ts', import.meta.url), 'utf8');
  assert.match(route, /session\?\.user\.role === 'admin'/);
  assert.match(route, /overLimit\(adminId\)/);
  assert.match(route, /generateVAPIDKeys\(\)/);
  assert.match(route, /isValidVapidKeyPair\(publicKey, resolvedPrivateKey\)/);
  assert.match(route, /saveIntegrationSettings\(adminId/);
  const getResponse = route.slice(route.indexOf('export async function GET'), route.indexOf('export async function POST'));
  assert.match(getResponse, /publicKey: resolved\.publicKey/);
  assert.doesNotMatch(getResponse, /privateKey\s*:/);
  assert.doesNotMatch(getResponse, /resolved\.privateKey/);
  const save = await readFile(new URL('../src/components/system-settings/WebPushCard.tsx', import.meta.url), 'utf8');
  assert.match(save, /setNotice\('Menyimpan konfigurasi Web Push…'\)/);
  assert.match(save, /Web Push tersimpan\. Private key dienkripsi/);
  assert.match(save, /setError\(errorText\(code\)\)/);
  assert.match(save, /disabled=\{!canSave\} onClick=\{\(\) => void save\(\)\}/);
  assert.match(save, /Menyimpan konfigurasi Web Push/);
  assert.match(save, /setError\(errorText\(code\)\)/);
  assert.match(route, /ADMIN_WEB_PUSH_SETTINGS_READ_FAILED/);
  assert.match(route, /ADMIN_WEB_PUSH_SETTINGS_SAVE_FAILED/);
  assert.match(route, /WEB_PUSH_SETTINGS_SAVE_FAILED/);
});
