import { createHmac, timingSafeEqual } from 'node:crypto';

// Shared by the route handler and the admin panel so the URL the admin copies
// can never drift from the path that actually receives callbacks.
export const LISTENER_WEBHOOK_PATH = '/api/payment-gateway/callback/listener';

// AutoMutasi emits a terminal event for every invoice. Only a paid invoice may
// trigger a refresh, but the rest must still be acknowledged: a 4xx makes the
// provider retry forever. Final state is always re-read from AutoMutasi, so
// ignoring an expired/failed event cannot lose money.
export const LISTENER_WEBHOOK_EVENTS = [
  'payment.succeeded',
  'payment.pending',
  'payment.expired',
  'payment.failed',
  'payment.cancelled',
] as const;

export type ListenerWebhookEvent = (typeof LISTENER_WEBHOOK_EVENTS)[number];

export function isListenerWebhookEvent(value: unknown): value is ListenerWebhookEvent {
  return typeof value === 'string' && (LISTENER_WEBHOOK_EVENTS as readonly string[]).includes(value);
}

export function verifyListenerWebhook(raw: Uint8Array, signature: string | null, secret: string) {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature) || Buffer.byteLength(secret) < 16) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export function readListenerWebhook(raw: Uint8Array, eventId: string | null) {
  try {
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const { id, event, invoice_id, environment, amount, payment_method } = data as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[\w.-]{1,80}$/.test(id) || id !== eventId || !isListenerWebhookEvent(event) ||
        typeof invoice_id !== 'string' || !/^[\w.-]{1,80}$/.test(invoice_id) ||
        (environment !== 'sandbox' && environment !== 'production') ||
        (payment_method !== 'qris' && payment_method !== 'account') ||
        typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) return null;
    return {
      id,
      event,
      invoiceId: invoice_id,
      environment: environment as 'sandbox' | 'production',
      amount,
      method: payment_method as 'qris' | 'account',
    };
  } catch {
    return null;
  }
}
