import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WEBHOOK_LOG_PAYLOAD_LIMIT,
  toJsonLines,
  webhookLogFileName,
  webhookLogPayload,
} from '../src/lib/webhook-log.ts';

test('webhook log payload keeps short bodies and truncates long ones', () => {
  const short = '{"id":"evt-1","event":"payment.succeeded"}';
  assert.equal(webhookLogPayload(short), short);
  assert.equal(webhookLogPayload(Buffer.from(short, 'utf8')), short);

  const long = 'x'.repeat(WEBHOOK_LOG_PAYLOAD_LIMIT + 500);
  const truncated = webhookLogPayload(long);
  assert.equal(truncated.endsWith('…[truncated]'), true);
  assert.equal(truncated.startsWith('x'.repeat(WEBHOOK_LOG_PAYLOAD_LIMIT)), true);
});

test('webhook log downloads are JSON Lines with ISO timestamps', () => {
  const lines = toJsonLines([
    {
      createdAt: new Date('2026-01-02T03:04:05.000Z'),
      provider: 'listener',
      eventId: 'evt-1',
      eventType: 'payment.succeeded',
      outcome: 'processed',
      httpStatus: 200,
      detail: 'DEPOSIT:dep-1',
      payload: '{"id":"evt-1"}',
    },
    {
      createdAt: '2026-01-02T03:05:00.000Z',
      provider: 'listener',
      eventId: null,
      eventType: null,
      outcome: 'rejected',
      httpStatus: 401,
      detail: 'SIGNATURE_MISSING',
      payload: null,
    },
  ]);
  const rows = lines.trimEnd().split('\n').map((line) => JSON.parse(line));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].createdAt, '2026-01-02T03:04:05.000Z');
  assert.equal(rows[1].outcome, 'rejected');
  assert.equal(toJsonLines([]), '');
});

test('webhook log file name is filesystem safe', () => {
  const name = webhookLogFileName(new Date('2026-01-02T03:04:05.678Z'));
  assert.equal(name, 'webhook-logs-2026-01-02T03-04-05-678Z.jsonl');
  assert.equal(/[\\/:*?"<>|]/.test(name), false);
});
