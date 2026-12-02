// Qrisly returns WIB wall-clock strings without an offset.
export function parseQrislyExpiry(value: unknown) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const normalized = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}+07:00`
    : trimmed;
  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) ? date : null;
}

// Qrisly adds its own unique code, so the payable amount is final_amount,
// never the amount we requested.
export function resolveQrislyPayableAmount(
  requested: number,
  finalAmount: unknown,
  originalAmount: unknown,
) {
  for (const candidate of [finalAmount, originalAmount]) {
    const amount = Number(candidate);
    if (Number.isSafeInteger(amount) && amount >= requested) return amount;
  }
  return null;
}

// `qris_id` arrives as a UUID string from upload-qris and as a number in the
// generate-qris documentation, so both shapes are accepted and stored verbatim.
export function readQrislyQrisId(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  return null;
}

export type QrislyCallbackPayload = {
  historyId: string;
  eventId: string;
  eventType: string;
};

// Qrisly posts `{ event, timestamp, data: { qris_history_id, status } }`; the
// earlier flat `{ history_id }` shape is still accepted for older deployments.
export function readQrislyCallbackPayload(body: Record<string, unknown>): QrislyCallbackPayload | null {
  const data = typeof body.data === 'object' && body.data !== null && !Array.isArray(body.data)
    ? body.data as Record<string, unknown>
    : body;
  const historyId = readQrislyQrisId(data.qris_history_id ?? data.history_id);
  if (!historyId || historyId.length > 128) return null;

  const eventType = typeof body.event === 'string' && body.event.trim()
    ? body.event.trim().slice(0, 64)
    : typeof data.status === 'string' && data.status.trim()
      ? data.status.trim().slice(0, 64)
      : 'payment';
  const rawEventId = typeof body.event_id === 'string' ? body.event_id.trim() : '';
  return {
    historyId,
    // Without an event id, the history id plus the event type is the natural key:
    // a paid event and an expired event for one QRIS are different deliveries.
    eventId: (rawEventId || `${historyId}:${eventType}`).slice(0, 128),
    eventType,
  };
}
