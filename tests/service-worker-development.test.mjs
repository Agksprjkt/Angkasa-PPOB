import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

test('development cleanup unregisters only this app worker and removes only app static caches', async () => {
  const source = readFileSync(new URL('../src/app/layout.tsx', import.meta.url), 'utf8');
  const script = source.split("__html: process.env.NODE_ENV === 'production' ? `")[1].split('` : `')[1].split('`,')[0];
  const removed = [];
  const unregistered = [];
  const registration = (path) => ({
    active: { scriptURL: `http://localhost:3000${path}` },
    unregister: async () => { unregistered.push(path); },
  });
  const caches = {
    keys: async () => ['payku-static-v4', 'unrelated-cache'],
    delete: async (name) => { removed.push(name); },
  };
  vm.runInNewContext(script, {
    URL, caches, window: { caches },
    navigator: { serviceWorker: { getRegistrations: async () => [registration('/sw.js'), registration('/other-worker.js')] } },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unregistered, ['/sw.js']);
  assert.deepEqual(removed, ['payku-static-v4']);
});
