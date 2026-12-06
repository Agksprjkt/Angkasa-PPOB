import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { readListenerWebhook, verifyListenerWebhook } from '@/lib/listener-webhook';
import { getDatabase } from '@/lib/server/db/client';
import { deposits, invoices } from '@/lib/server/db/schema';
import { getListenerConfig } from '@/lib/server/integration-settings';
import { refreshListenerDeposit } from '@/lib/server/listener-deposits';
import { refreshListenerOrder } from '@/lib/server/listener-orders';
import { clientAddress, consumeRateLimit } from '@/lib/server/rate-limit';
import { claimWebhookEvent, markWebhookEventProcessed } from '@/lib/server/webhook-events';
import { logWebhookAttempt } from '@/lib/server/webhook-logs';
import type { WebhookLogOutcome } from '@/lib/webhook-log';

export const runtime = 'nodejs';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

// Every exit path writes one log row so the admin can tell "the provider never
// called" from "we rejected the signature" without SSH access to the container.
async function reject(
  status: number,
  error: string,
  detail: string,
  extra: { raw?: Uint8Array; eventId?: string | null; eventType?: string | null; outcome?: WebhookLogOutcome } = {},
) {
  await logWebhookAttempt({
    provider: 'listener',
    eventId: extra.eventId ?? null,
    eventType: extra.eventType ?? null,
    outcome: extra.outcome ?? 'rejected',
    httpStatus: status,
    detail,
    raw: extra.raw ?? null,
  });
  return reply({ error }, status);
}

export async function POST(request: Request) {
  try {
    const signature = request.headers.get('x-signature');
    const eventId = request.headers.get('x-event-id');
    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) {
      return reject(401, 'UNAUTHORIZED', 'SIGNATURE_MISSING', { eventId });
    }
    if (await consumeRateLimit(`ppob:rate:webhook:listener:${clientAddress(request)}`, 120, 60_000) === false) {
      return reject(429, 'RATE_LIMITED', 'RATE_LIMITED', { eventId });
    }
    const reader = request.body?.getReader();
    if (!reader) return reject(400, 'INVALID_WEBHOOK_BODY', 'BODY_MISSING', { eventId });
    const buffer = new Uint8Array(4096);
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.length > buffer.length) {
        await reader.cancel();
        return reject(413, 'REQUEST_TOO_LARGE', 'BODY_TOO_LARGE', { eventId });
      }
      buffer.set(value, offset);
      offset += value.length;
    }
    const raw = buffer.subarray(0, offset);
    const config = await getListenerConfig();
    if (!config.webhookSecret) {
      return reject(503, 'WEBHOOK_UNAVAILABLE', 'SECRET_NOT_CONFIGURED', { eventId, raw });
    }
    if (!verifyListenerWebhook(raw, signature, config.webhookSecret)) {
      return reject(401, 'UNAUTHORIZED', 'SIGNATURE_INVALID', { eventId, raw });
    }
    const event = readListenerWebhook(raw, eventId);
    if (!event) {
      return reject(400, 'INVALID_WEBHOOK_BODY', 'PAYLOAD_INVALID', { eventId, raw });
    }
    if (event.environment !== config.environment) {
      return reject(400, 'INVALID_WEBHOOK_BODY', 'ENVIRONMENT_MISMATCH', {
        eventId, eventType: event.event, raw,
      });
    }

    const db = getDatabase();
    const [invoice] = await db.select({ id: invoices.id }).from(invoices).where(and(
      eq(invoices.providerReference, event.invoiceId), eq(invoices.paymentMethod, 'listener'),
      eq(invoices.listenerEnvironment, event.environment), eq(invoices.listenerMethod, event.method),
      eq(invoices.payableAmount, event.amount),
    )).limit(1);
    const deposit = invoice ? null : (await db.select({ id: deposits.id }).from(deposits).where(and(
      eq(deposits.providerReference, event.invoiceId), eq(deposits.type, 'listener'),
      eq(deposits.listenerEnvironment, event.environment), eq(deposits.listenerMethod, event.method),
      eq(deposits.payableAmount, event.amount),
    )).limit(1))[0];
    if (!invoice && !deposit) {
      // Acknowledged so the provider stops retrying, but logged: this is the row
      // that explains a payment the provider says succeeded and PPOB ignored.
      await logWebhookAttempt({
        provider: 'listener', eventId: event.id, eventType: event.event,
        outcome: 'unmatched', httpStatus: 200, detail: 'INVOICE_NOT_FOUND', raw,
      });
      return reply({ received: true });
    }

    // Only a paid event may move money. Expired/failed/cancelled/pending are
    // acknowledged and recorded; the reconciler confirms the real state anyway.
    if (event.event !== 'payment.succeeded') {
      await logWebhookAttempt({
        provider: 'listener', eventId: event.id, eventType: event.event,
        outcome: 'ignored', httpStatus: 200, detail: 'EVENT_NOT_SETTLED', raw,
      });
      return reply({ received: true });
    }

    const claim = await claimWebhookEvent('listener', event.id, event.event);
    if (claim.replayed) {
      await logWebhookAttempt({
        provider: 'listener', eventId: event.id, eventType: event.event,
        outcome: 'replayed', httpStatus: 200, detail: 'ALREADY_PROCESSED', raw,
      });
      return reply({ received: true });
    }
    if (invoice) await refreshListenerOrder(invoice.id);
    else if (deposit) await refreshListenerDeposit(deposit.id, true);
    await markWebhookEventProcessed('listener', claim.id);
    await logWebhookAttempt({
      provider: 'listener', eventId: event.id, eventType: event.event,
      outcome: 'processed', httpStatus: 200,
      detail: invoice ? `INVOICE:${invoice.id}` : `DEPOSIT:${deposit?.id ?? ''}`, raw,
    });
    return reply({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[LISTENER_WEBHOOK_PROCESSING_FAILED]', message);
    await logWebhookAttempt({
      provider: 'listener', outcome: 'failed', httpStatus: 503, detail: message,
    });
    return reply({ error: 'WEBHOOK_PROCESSING_FAILED' }, 503);
  }
}
