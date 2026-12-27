import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldHideChatSupport } from '../src/lib/chat-support.ts';

test('hides the global chat button on admin and customer/member dashboard routes only', () => {
  for (const path of ['/admin', '/admin/settings', '/dashboard', '/dashboard/settings', '/agent', '/agent/transactions']) {
    assert.equal(shouldHideChatSupport(path), true, path);
  }
  for (const path of ['/', '/produk', '/checkout/pulsa/axis', '/administrator', null]) {
    assert.equal(shouldHideChatSupport(path), false, String(path));
  }
});
