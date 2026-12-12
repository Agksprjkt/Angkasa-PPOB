import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { transactions } from '@/lib/server/db/schema';
import { getDigiflazzConfig } from '@/lib/server/integration-settings';
import { reconcileBalanceOrder } from '@/lib/server/orders/reconcile-balance-order';
import { reconcileListenerOrder } from '@/lib/server/orders/reconcile-listener-order';
import { isDigiflazzStatusCheckSafe } from '@/lib/digiflazz-protocol';

export const runtime = 'nodejs';

function errorResponse(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Re-reads the provider status of a pending QRIS order.
 *
 * Deliberately not a retry: no order is created and no balance is touched, so
 * pressing it can never charge the buyer twice.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ transactionId: string }> },
) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') return errorResponse('FORBIDDEN', 403);

  if (Number(request.headers.get('content-length') ?? 0) > 1_024) {
    return errorResponse('REQUEST_TOO_LARGE', 413);
  }

  const { transactionId } = await params;
  const current = await getDatabase()
    .select({
      status: transactions.status,
      paymentMethod: transactions.paymentMethod,
      invoiceId: transactions.invoiceId,
      createdAt: transactions.createdAt,
      referenceId: transactions.referenceId,
      vendorResponse: transactions.vendorResponse,
    })
    .from(transactions)
    .where(eq(transactions.id, transactionId))
    .limit(1)
    .then((rows) => rows[0]);
  if (!current) return errorResponse('TRANSACTION_NOT_FOUND', 404);
  if (current.paymentMethod === 'balance') {
    const body = await request.json().catch(() => ({}));
    if (typeof body !== 'object' || body === null || !('confirmProviderSync' in body) || body.confirmProviderSync !== true) {
      return errorResponse('SYNC_CONFIRMATION_REQUIRED', 400);
    }
    if (current.status !== 'pending' && current.status !== 'success') {
      return errorResponse('TRANSACTION_NOT_SYNCABLE', 409);
    }
    if (!isDigiflazzStatusCheckSafe(current.createdAt, new Date())) {
      return errorResponse('DIGIFLAZZ_STATUS_CHECK_TOO_OLD', 409);
    }
    let config;
    try {
      config = await getDigiflazzConfig();
    } catch {
      return errorResponse('VENDOR_SETTINGS_UNAVAILABLE', 503);
    }
    if (!config.username || !config.apiKey || (config.mode !== 'sandbox' && config.mode !== 'production')) {
      return errorResponse('VENDOR_NOT_CONFIGURED', 503);
    }
    const reconciliationVendor = current.vendorResponse?.reconciliation?.vendor ?? 'Digiflazz';
    if (reconciliationVendor !== 'Digiflazz') return errorResponse('SYNC_REQUIRES_DIGIFLAZZ_ORDER', 409);
    const isSettledCorrection = current.status === 'success';
    try {
      const applied = await reconcileBalanceOrder(transactionId, {
        username: config.username,
        apiKey: config.apiKey,
        mode: config.mode as 'sandbox' | 'production',
      }, {
        force: true,
        allowSettledCorrection: isSettledCorrection,
      });
      if (!applied) return errorResponse('SYNC_ALREADY_RUNNING', 409);
      const updated = await getDatabase().select().from(transactions)
        .where(eq(transactions.id, transactionId)).limit(1).then((rows) => rows[0]);
      return NextResponse.json({ transaction: updated }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message === 'DIGIFLAZZ_STATUS_CHECK_TOO_OLD') return errorResponse(message, 409);
      if (message === 'TRANSACTION_ALREADY_REFUNDED' || message === 'REFUND_ALREADY_RECORDED') return errorResponse('TRANSACTION_ALREADY_REFUNDED', 409);
      console.error('[ADMIN_TRANSACTION_DIGIFLAZZ_SYNC_FAILED]', transactionId, message || 'Unknown status query error');
      return errorResponse('TRANSACTION_SYNC_FAILED', 503);
    }
  }
  if (!current.invoiceId) return errorResponse('SYNC_REQUIRES_A_LISTENER_ORDER', 409);
  if (current.status !== 'pending') return errorResponse('ONLY_PENDING_TRANSACTIONS_CAN_BE_SYNCED', 409);

  try {
    const applied = await reconcileListenerOrder(current.invoiceId, { force: true });
    if (!applied) {
      return NextResponse.json(
        { error: 'SYNC_ALREADY_RUNNING' },
        { status: 202, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const updated = await getDatabase()
      .select()
      .from(transactions)
      .where(eq(transactions.id, transactionId))
      .limit(1)
      .then((rows) => rows[0]);
    return NextResponse.json(
      { transaction: updated },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error(
      '[ADMIN_TRANSACTION_SYNC_FAILED]',
      transactionId,
      error instanceof Error ? error.message : 'Unknown reconciliation error',
    );
    return errorResponse('TRANSACTION_SYNC_FAILED', 503);
  }
}
