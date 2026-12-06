// Pure helpers for the downloadable webhook log. No database import so the
// format can be tested without a running server.

export const WEBHOOK_LOG_PAYLOAD_LIMIT = 2048;

export type WebhookLogOutcome =
  | 'processed'
  | 'replayed'
  | 'unmatched'
  | 'ignored'
  | 'rejected'
  | 'failed';

export type WebhookLogRow = {
  createdAt: Date | string;
  provider: string;
  eventId: string | null;
  eventType: string | null;
  outcome: string;
  httpStatus: number;
  detail: string | null;
  payload: string | null;
};

// The raw body is the only evidence of what the provider actually sent, so it is
// kept — but truncated: a log table that grows without bound is a worse problem
// than a payload cut off mid-JSON, and the useful fields sit at the front.
export function webhookLogPayload(raw: Uint8Array | string) {
  const text = typeof raw === 'string'
    ? raw
    : new TextDecoder('utf-8').decode(raw);
  return text.length <= WEBHOOK_LOG_PAYLOAD_LIMIT
    ? text
    : `${text.slice(0, WEBHOOK_LOG_PAYLOAD_LIMIT)}…[truncated]`;
}

export function webhookLogFileName(now: Date) {
  return `webhook-logs-${now.toISOString().replace(/[:.]/g, '-')}.jsonl`;
}

// JSON Lines: one object per line so the file can be tailed, grepped and piped
// through jq without loading it whole.
export function toJsonLines(rows: WebhookLogRow[]) {
  return rows
    .map((row) => JSON.stringify({
      ...row,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
    }))
    .join('\n')
    .concat(rows.length ? '\n' : '');
}
