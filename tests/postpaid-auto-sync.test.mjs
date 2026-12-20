import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/server/digiflazz-product-sync.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source.slice(source.indexOf('export async function runDigiflazzProductSync(')), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const result = { total: 1, synced: 1, created: 0, updated: 1, skipped: 0 };
function setup({ enabled = true, failPrepaid = false, failPostpaid = false, allowed = true, locked = false } = {}) {
  const state = { enabled, interval: '1d', nextRunAt: null, postpaid: { nextRunAt: null } };
  const calls = [];
  const dependencies = {
    runWithSyncLock: async (task) => locked ? { skipped: 'SYNC_ALREADY_RUNNING' } : { result: await task() },
    getDigiflazzAutoSyncConfig: async () => structuredClone(state),
    isSyncAllowed: () => allowed,
    getOperationalHours: () => ({}),
    isDigiflazzProductSyncDue: (on, due, now) => on && (!due || Date.parse(due) <= now.getTime()),
    syncDigiflazzProducts: async () => { calls.push('prepaid'); if (failPrepaid) throw new Error('prepaid failed'); return result; },
    syncDigiflazzPostpaidProducts: async () => { calls.push('postpaid'); if (failPostpaid) throw new Error('postpaid failed'); return result; },
    saveDigiflazzAutoSyncState: async (patch) => Object.assign(state, patch),
    saveDigiflazzPostpaidSyncState: async (patch) => { state.postpaid = patch; },
    getNextDigiflazzProductSyncAt: (now) => new Date(now.getTime() + 86400000),
    clampToSyncWindow: (date) => date,
    invalidateCatalog: async () => {},
  };
  const exports = {};
  new Function('exports', ...Object.keys(dependencies), compiled)(exports, ...Object.values(dependencies));
  return { run: exports.runDigiflazzProductSync, state, calls };
}

test('postpaid runs only six minutes after prepaid completion, once, preserving prepaid result', async () => {
  const { run, state, calls } = setup();
  await run('scheduled');
  const due = Date.parse(state.postpaid.nextRunAt);
  assert.equal(due - Date.parse(state.lastRunAt), 360000);
  assert.deepEqual(calls, ['prepaid']);
  assert.equal((await run('scheduled', new Date(due - 1))).skipped, 'SYNC_NOT_DUE');
  await run('scheduled', new Date(due));
  assert.deepEqual(calls, ['prepaid', 'postpaid']);
  assert.equal(state.postpaid.nextRunAt, null);
  assert.equal(state.postpaid.lastStatus, 'success');
  assert.equal(state.lastStatus, 'success');
  assert.equal((await run('scheduled', new Date(due + 1))).skipped, 'SYNC_NOT_DUE');
});

test('pending work survives a fresh runner and waits outside operational hours or while locked', async () => {
  const first = setup();
  await first.run('scheduled');
  const restored = setup();
  Object.assign(restored.state, structuredClone(first.state));
  await restored.run('scheduled', new Date(restored.state.postpaid.nextRunAt));
  assert.deepEqual(restored.calls, ['postpaid']);
  for (const options of [{ allowed: false }, { locked: true }]) {
    const paused = setup(options);
    paused.state.postpaid.nextRunAt = new Date(0).toISOString();
    const outcome = await paused.run('scheduled');
    assert.equal(outcome.skipped, options.locked ? 'SYNC_ALREADY_RUNNING' : 'SYNC_OUTSIDE_WINDOW');
    assert.deepEqual(paused.calls, []);
    assert.equal(paused.state.postpaid.nextRunAt, new Date(0).toISOString());
  }
});

test('manual prepaid does not queue postpaid and disabled auto-sync cannot execute pending work', async () => {
  const manual = setup();
  await manual.run('manual');
  assert.equal(manual.state.postpaid.nextRunAt, null);
  const disabled = setup({ enabled: false });
  disabled.state.postpaid.nextRunAt = new Date(0).toISOString();
  await disabled.run('scheduled');
  assert.deepEqual(disabled.calls, []);
});

test('prepaid failure does not queue postpaid; postpaid failure does not overwrite prepaid success', async () => {
  const prepaid = setup({ failPrepaid: true });
  await assert.rejects(prepaid.run('scheduled'), /prepaid failed/);
  assert.equal(prepaid.state.postpaid.nextRunAt, null);
  const postpaid = setup({ failPostpaid: true });
  await postpaid.run('scheduled');
  await assert.rejects(postpaid.run('scheduled', new Date(postpaid.state.postpaid.nextRunAt)), /postpaid failed/);
  assert.equal(postpaid.state.lastStatus, 'success');
  assert.equal(postpaid.state.postpaid.lastStatus, 'failed');
  assert.equal(postpaid.state.postpaid.nextRunAt, null);
});
