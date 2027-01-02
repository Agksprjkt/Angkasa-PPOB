import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import nextConfig from '../next.config.mjs';

// The Next test runtime needs the same async context primitive as a Next server.
import 'next/dist/server/node-environment-baseline.js';
import { getRewrittenUrl, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server.js';

test('only root IndexNow files bypass page rendering, not missing pages or nested paths', async () => {
  const request = (path) => unstable_getResponseFromNextConfig({ url: 'https://store.example' + path, nextConfig });
  const key = '0123456789abcdef0123456789abcdef';
  const response = await request('/' + key + '.txt');
  assert.equal(new URL(getRewrittenUrl(response)).pathname, '/api/indexnow/' + key);
  for (const url of ['/halaman-hilang', '/alamat/yang/salah', '/robots.txt', '/folder/' + key + '.txt']) {
    assert.equal(getRewrittenUrl(await request(url)), null, url);
  }
});

function loadPage(path, role) {
  const source = readFileSync(new URL('../src/app/' + path + '/page.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const deps = {
    'next/headers': { headers: async () => new Headers() },
    'next/navigation': {
      forbidden() { throw new Error('403'); },
      redirect(to) { throw new Error('redirect:' + to); },
    },
    '@/lib/server/auth': { getAuth: () => ({ api: { getSession: async () => role && { user: { role } } } }) },
    'react/jsx-runtime': { jsx: () => 'allowed' },
  };
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (name) => deps[name] ?? {});
  return exports.default;
}

test('a guest keeps the login redirect, but a signed-in customer gets 403 for staff pages', async () => {
  for (const route of ['admin', 'agent', 'agent/settings', 'agent/transactions', 'agent/mutations']) {
    await assert.rejects(loadPage(route, 'user')({}), { message: '403' }, route);
    await assert.rejects(loadPage(route, null)({}), { message: 'redirect:' + (route === 'admin' ? '/admin/login' : '/') }, route);
  }
  assert.equal(await loadPage('admin', 'admin')({}), 'allowed');
  assert.equal(await loadPage('agent', 'agent')({}), 'allowed');
  for (const role of ['admin', 'agent']) {
    await assert.rejects(loadPage('dashboard', role)({}), { message: 'redirect:/' + role });
  }
});
