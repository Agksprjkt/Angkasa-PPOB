import 'server-only';

import { randomUUID } from 'node:crypto';
import { and, gte, lt, eq } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { webhookLogs } from '@/lib/server/db/schema';
import { webhookLogPayload, type WebhookLogOutcome } from '@/lib/webhook-log';

export type WebhookLogEntry = {
  provider: string;
  eventId?: string | null;
  eventType?: string | null;
  outcome: WebhookLogOutcome;
  httpStatus: number;
  detail?: string | null;
  raw?: Uint8Array | string | null;
};

// Logging must never be the reason a webhook fails: a full disk or a locked
// database would otherwise turn a working payment into a provider retry loop.
// The caller gets a resolved promise either way.
export async function logWebhookAttempt(entry: WebhookLogEntry) {
  try {
    await getDatabase().insert(webhookLogs).values({
      id: randomUUID(),
      provider: entry.provider,
      eventId: entry.eventId ?? null,
      eventType: entry.eventType ?? null,
      outcome: entry.outcome,
      httpStatus: entry.httpStatus,
      detail: entry.detail ?? null,
      payload: entry.raw == null ? null : webhookLogPayload(entry.raw),
    });
  } catch (error) {
    console.error(
      '[WEBHOOK_LOG_WRITE_FAILED]',
      error instanceof Error ? error.message : 'Unknown error',
    );
  }
}

// Retention runs on download instead of on a cron: the only consumer of the
// table is the admin, so the table never needs to hold more than one window.
export async function pruneWebhookLogs(retentionDays: number, now = new Date()) {
  const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
  try {
    await getDatabase()
      .delete(webhookLogs)
      .where(lt(webhookLogs.createdAt, cutoff));
  } catch (error) {
    console.error(
      '[WEBHOOK_LOG_PRUNE_FAILED]',
      error instanceof Error ? error.message : 'Unknown error',
    );
  }
}

export async function listWebhookLogs(provider: string, days: number, now = new Date()) {
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return getDatabase()
    .select({
      createdAt: webhookLogs.createdAt,
      provider: webhookLogs.provider,
      eventId: webhookLogs.eventId,
      eventType: webhookLogs.eventType,
      outcome: webhookLogs.outcome,
      httpStatus: webhookLogs.httpStatus,
      detail: webhookLogs.detail,
      payload: webhookLogs.payload,
    })
    .from(webhookLogs)
    .where(and(eq(webhookLogs.provider, provider), gte(webhookLogs.createdAt, since)))
    .orderBy(webhookLogs.createdAt);
}
