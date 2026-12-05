import { createHmac, timingSafeEqual } from 'node:crypto';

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
    if (typeof id !== 'string' || !/^[\w.-]{1,80}$/.test(id) || id !== eventId || event !== 'payment.succeeded' ||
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
