import 'server-only';

import { and, eq, lt, sql } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { invoices, transactions, users } from '@/lib/server/db/schema';
import { applyBalanceDelta } from '@/lib/server/wallet';
import { settleFlashSaleForTransaction } from '@/lib/server/flash-sales';
import { settleVoucherForTransaction } from '@/lib/server/vouchers';
import {
  decideStuckOrderAction,
  describeStuckOrderOutcome,
  stuckOrderAgeMs,
  stuckOrderAttemptLimit,
} from '@/lib/orders/stuck-order-core';

/** Candidate rows must not be blocked for review already; those are an admin's. */
export async function listStuckOrders(limit = 25) {
  return getDatabase()
    .select({
      id: transactions.id,
      referenceId: transactions.referenceId,
      userId: transactions.userId,
      customerPhone: transactions.customerPhone,
      productName: transactions.productName,
      destination: transactions.destination,
      amount: transactions.amount,
      paymentMethod: transactions.paymentMethod,
      invoiceId: transactions.invoiceId,
      createdAt: transactions.createdAt,
      pendingAttempts: transactions.pendingAttempts,
    })
    .from(transactions)
    .where(and(
      eq(transactions.status, 'pending'),
      eq(transactions.needsManualReview, false),
      sql`${transactions.pendingAttempts} >= ${stuckOrderAttemptLimit}`,
      lt(transactions.createdAt, new Date(Date.now() - stuckOrderAgeMs)),
    ))
    .limit(limit);
}

/**
 * Ends a pending order the vendor never answered definitively.
 *
 * Every branch is guarded by `status = 'pending'`, so a webhook that lands at the
 * same moment wins and this function does nothing. The wallet credit uses a
 * dedicated idempotency key per order, so running twice — or an admin pressing
 * "Gagal + refund" afterwards — can never credit twice.
 */
export async function settleStuckOrder(row: {
  id: string;
  referenceId: string;
  userId: string | null;
  productName: string;
  amount: number;
  paymentMethod: string;
  invoiceId: string | null;
  createdAt: Date;
  pendingAttempts: number;
}) {
  const action = decideStuckOrderAction({
    paymentMethod: row.paymentMethod,
    hasOwner: Boolean(row.userId),
    ageMs: Date.now() - row.createdAt.getTime(),
    attempts: row.pendingAttempts,
  });
  if (action === 'wait') return null;

  const outcome = describeStuckOrderOutcome(action);
  const now = new Date();
  const vendorResponse = {
    code: outcome.code,
    message: `Tidak ada jawaban pasti dari penyedia setelah ${row.pendingAttempts} percobaan. ${outcome.note}`,
    rc: outcome.code,
    rawTime: now.toISOString(),
  };

  const applied = await getDatabase().transaction(async (tx) => {
    const [updated] = await tx
      .update(transactions)
      .set({
        status: 'failed',
        needsManualReview: action === 'manual-review',
        manualReviewAt: action === 'manual-review' ? now : null,
        vendorResponse,
        updatedAt: now,
      })
      .where(and(
        eq(transactions.id, row.id),
        eq(transactions.status, 'pending'),
      ))
      .returning({ id: transactions.id });
    if (!updated) return false;

    await settleFlashSaleForTransaction(tx, row.id, 'released', now);
    await settleVoucherForTransaction(tx, row.id, 'released', now);

    if (row.invoiceId) {
      await tx
        .update(invoices)
        .set({
          transactionStatus: 'failed',
          // Only an anonymous QRIS buyer still needs a human: the money is at the
          // gateway and there is no wallet to credit. A registered buyer was
          // already credited, so the invoice stays paid.
          ...(action === 'manual-review' && row.paymentMethod !== 'balance'
            ? { paymentStatus: 'review' as const }
            : {}),
          updatedAt: now,
        })
        .where(eq(invoices.id, row.invoiceId));
    }

    if ((action === 'refund-balance' || action === 'credit-balance') && row.userId) {
      const walletResult = await applyBalanceDelta(tx, {
        idempotencyKey: `stuck:${row.referenceId}`,
        userId: row.userId,
        type: 'credit',
        amount: row.amount,
        reference: row.referenceId,
        note: `Pengembalian dana ${row.productName} (tidak ada jawaban penyedia)`,
        updatedAt: now,
      });
      if ('error' in walletResult) throw new Error(walletResult.error);
    }

    return true;
  });

  return applied ? { action, userId: row.userId } : null;
}

export async function markStuckOrderNotified(transactionId: string, notifiedAt = new Date()) {
  await getDatabase()
    .update(transactions)
    .set({ pendingNotifiedAt: notifiedAt })
    .where(eq(transactions.id, transactionId));
}

/** Phone for the failure message: the order's own number first, then the account. */
export async function resolveNotificationPhone(
  userId: string | null,
  customerPhone: string | null,
) {
  if (customerPhone?.trim()) return customerPhone.trim();
  if (!userId) return null;
  const [user] = await getDatabase()
    .select({ phone: users.phoneNumber })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user?.phone?.trim() || null;
}
