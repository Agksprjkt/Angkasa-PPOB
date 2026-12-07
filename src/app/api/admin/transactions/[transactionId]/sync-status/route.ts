import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { transactions } from '@/lib/server/db/schema';
import { reconcileListenerOrder } from '@/lib/server/orders/reconcile-listener-order';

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

  const { transactionId } = await params;
  const current = await getDatabase()
    .select({
      status: transactions.status,
      paymentMethod: transactions.paymentMethod,
      invoiceId: transactions.invoiceId,
    })
    .from(transactions)
    .where(eq(transactions.id, transactionId))
    .limit(1)
    .then((rows) => rows[0]);
  if (!current) return errorResponse('TRANSACTION_NOT_FOUND', 404);
  if (current.paymentMethod === 'balance' || !current.invoiceId) {
    return errorResponse('SYNC_REQUIRES_A_LISTENER_ORDER', 409);
  }
  if (current.status !== 'pending') {
    return errorResponse('ONLY_PENDING_TRANSACTIONS_CAN_BE_SYNCED', 409);
  }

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
