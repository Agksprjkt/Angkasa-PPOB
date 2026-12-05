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

export const runtime = 'nodejs';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  try {
    const signature = request.headers.get('x-signature');
    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return reply({ error: 'UNAUTHORIZED' }, 401);
    if (await consumeRateLimit(`ppob:rate:webhook:listener:${clientAddress(request)}`, 120, 60_000) === false) {
      return reply({ error: 'RATE_LIMITED' }, 429);
    }
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: 'INVALID_WEBHOOK_BODY' }, 400);
    const buffer = new Uint8Array(4096);
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.length > buffer.length) {
        await reader.cancel();
        return reply({ error: 'REQUEST_TOO_LARGE' }, 413);
      }
      buffer.set(value, offset);
      offset += value.length;
    }
    const raw = buffer.subarray(0, offset);
    const config = await getListenerConfig();
    if (!config.webhookSecret) return reply({ error: 'WEBHOOK_UNAVAILABLE' }, 503);
    if (!verifyListenerWebhook(raw, signature, config.webhookSecret)) return reply({ error: 'UNAUTHORIZED' }, 401);
    const event = readListenerWebhook(raw, request.headers.get('x-event-id'));
    if (!event || event.environment !== config.environment) return reply({ error: 'INVALID_WEBHOOK_BODY' }, 400);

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
    if (!invoice && !deposit) return reply({ received: true });
    const claim = await claimWebhookEvent('listener', event.id, event.event);
    if (!claim.replayed) {
      if (invoice) await refreshListenerOrder(invoice.id);
      else if (deposit) await refreshListenerDeposit(deposit.id, true);
      await markWebhookEventProcessed('listener', claim.id);
    }
    return reply({ received: true });
  } catch (error) {
    console.error('[LISTENER_WEBHOOK_PROCESSING_FAILED]', error instanceof Error ? error.message : 'Unknown error');
    return reply({ error: 'WEBHOOK_PROCESSING_FAILED' }, 503);
  }
}
