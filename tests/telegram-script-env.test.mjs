import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The maintenance scripts are POSIX sh and run on the VPS. They are skipped
// where no shell is available rather than silently passing.
const shell = process.env.SHELL_UNDER_TEST
  ?? (spawnSync('bash', ['-c', 'true']).status === 0 ? 'bash' : null);

test('telegram.sh reads the app .env without evaluating it as shell', { skip: shell ? false : 'no POSIX shell available' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'ppob-telegram-'));
  try {
    // The live VPS .env holds this exact shape: a value containing a space.
    writeFileSync(join(dir, '.env'), [
      'PAYMENT_RECONCILER_SECRET=' + 'a'.repeat(32),
      'TELEGRAM_INTERNAL_URL=http://127.0.0.1:3000/api/internal/telegram',
      'POSTGRES_USER=ppob',
      'POSTGRES_DB=ppobdb',
      'PPOB_SITE_ADDRESS=angkasapay.store, www.angkasapay.store',
      '',
    ].join('\n'));

    const result = spawnSync(shell, ['-c', [
      'set -eu',
      '. scripts/telegram.sh',
      'printf \'%s|%s|%s|%s|%s\' "$telegram_secret" "$telegram_url" "$telegram_status_url" "$(app_env_value POSTGRES_USER)" "$(app_env_value POSTGRES_DB)"',
    ].join('\n')], {
      cwd: process.cwd(),
      env: { ...process.env, DEPLOY_DIR: dir, TELEGRAM_ENV_FILE: join(dir, '.env') },
      encoding: 'utf8',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      `${'a'.repeat(32)}|http://127.0.0.1:3000/api/internal/telegram|http://127.0.0.1:3000|ppob|ppobdb`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('telegram.sh exposes delete for the retention prune', { skip: shell ? false : 'no POSIX shell available' }, () => {
  const result = spawnSync(shell, ['-c', '. scripts/telegram.sh; command -v telegram_delete_message > /dev/null && echo present'], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
});
