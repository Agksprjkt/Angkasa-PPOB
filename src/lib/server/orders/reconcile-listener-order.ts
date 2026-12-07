import 'server-only';

import { and, eq, lt } from 'drizzle-orm';
import { checkDigiflazzTransactionStatus } from '@/lib/digiflazz';
import {
  isDigiflazzStatusCheckSafe,
  readDigiflazzTransactionResponse,
} from '@/lib/digiflazz-protocol';
import { checkTokoVoucherTransactionStatus } from '@/lib/tokovoucher';
import { getDigiflazzConfig, getTokoVoucherConfig } from '@/lib/server/integration-settings';
import { getDatabase } from '@/lib/server/db/client';
import { invoices, transactions } from '@/lib/server/db/schema';
import {
  applyDigiflazzTransactionStatus,
  applyTokoVoucherTransactionStatus,
} from '@/lib/server/orders/apply-digiflazz-status';
import { resolveListenerStatusQuery } from '@/lib/orders/listener-reconciliation-core';

export const listenerOrderReconciliationCooldownMs = 2 * 60_000;
export const listenerOrderTokoVoucherCooldownMs = 10 * 60_000;

/**
 * Re-queries an already-paid QRIS order at the provider.
 *
 * The order reference is reused, so Digiflazz answers with the status of the
 * transaction it already has instead of creating a second order. Settlement goes
 * through the same path as the webhook, so a slow callback and this sweep can
 * never both apply a refund.
 *
 * Returns false when there is nothing to do (not pending, or claimed by another
 * worker); throws when the provider gave no definite answer so the caller can
 * count the attempt and let the stuck-order sweep take over.
 */
export async function reconcileListenerOrder(
  invoiceId: string,
  options: { force?: boolean } = {},
) {
  const db = getDatabase();
  const row = await db
    .select({ invoice: invoices, transaction: transactions })
    .from(invoices)
    .innerJoin(transactions, eq(transactions.invoiceId, invoices.id))
    .where(and(
      eq(invoices.id, invoiceId),
      eq(invoices.paymentMethod, 'listener'),
      eq(transactions.status, 'pending'),
      eq(transactions.paymentMethod, 'listener'),
    ))
    .limit(1)
    .then((rows) => rows[0]);
  if (!row) return false;

  const query = resolveListenerStatusQuery({
    reconciliation: row.transaction.vendorResponse?.reconciliation,
    invoiceVendorCode: row.invoice.vendorCode,
    destination: row.invoice.destination,
    serverZoneId: row.invoice.serverZoneId,
  });
  if (!query) throw new Error('LISTENER_ORDER_VENDOR_DETAILS_MISSING');

  const isTokoVoucher = query.vendor === 'TokoVoucher';
  const cooldownMs = options.force
    ? 30_000
    : isTokoVoucher
      ? listenerOrderTokoVoucherCooldownMs
      : listenerOrderReconciliationCooldownMs;
  // Claiming on `updatedAt` keeps the buyer's order page from hammering the
  // provider on every poll while still letting the cron retry later.
  const claimed = await db
    .update(transactions)
    .set({ updatedAt: new Date() })
    .where(and(
      eq(transactions.id, row.transaction.id),
      eq(transactions.status, 'pending'),
      lt(transactions.updatedAt, new Date(Date.now() - cooldownMs)),
    ))
    .returning({ id: transactions.id });
  if (!claimed[0]) return false;

  if (isTokoVoucher) {
    const config = await getTokoVoucherConfig();
    if (!config.memberCode || !config.secret) {
      throw new Error('TOKOVOUCHER_CREDENTIALS_NOT_CONFIGURED');
    }
    const response = await checkTokoVoucherTransactionStatus(
      {
        memberCode: config.memberCode,
        secret: config.secret,
        defaultSignature: config.defaultSignature,
        mode: config.mode,
      },
      { refId: row.transaction.referenceId },
    );
    if (response.refId !== row.transaction.referenceId) {
      throw new Error('TokoVoucher returned an unclear transaction status.');
    }
    await applyTokoVoucherTransactionStatus(row.transaction.id, response);
    await clearAttemptsWhenStillPending(row.transaction.id);
    return true;
  }

  // Re-querying after the 90-day window makes Digiflazz create a brand new
  // transaction, so an old order is parked for an admin instead.
  if (!isDigiflazzStatusCheckSafe(row.transaction.createdAt, new Date())) {
    const now = new Date();
    await db
      .update(transactions)
      .set({ needsManualReview: true, manualReviewAt: now, updatedAt: now })
      .where(and(
        eq(transactions.id, row.transaction.id),
        eq(transactions.status, 'pending'),
      ));
    return true;
  }

  const config = await getDigiflazzConfig();
  if (
    !config.username ||
    !config.apiKey ||
    (config.mode !== 'sandbox' && config.mode !== 'production')
  ) {
    throw new Error('DIGIFLAZZ_CREDENTIALS_NOT_CONFIGURED');
  }
  const reconciliation = row.transaction.vendorResponse?.reconciliation;
  if (reconciliation?.mode && reconciliation.mode !== config.mode) {
    throw new Error('Digiflazz mode changed since this order was submitted.');
  }

  const result: unknown = await checkDigiflazzTransactionStatus(
    { username: config.username, apiKey: config.apiKey, mode: config.mode },
    {
      buyerSkuCode: query.buyerSkuCode,
      customerNo: query.customerNo,
      refId: row.transaction.referenceId,
    },
  );
  const response = readDigiflazzTransactionResponse(result);
  if (!response || response.refId !== row.transaction.referenceId) {
    throw new Error('Digiflazz returned an unclear transaction status.');
  }
  await applyDigiflazzTransactionStatus(row.transaction.id, response);
  await clearAttemptsWhenStillPending(row.transaction.id);
  return true;
}

/**
 * The vendor answered "pending", so the order is progressing normally. Clearing
 * the failure counter keeps a slow-but-healthy order out of the stuck sweep.
 */
async function clearAttemptsWhenStillPending(transactionId: string) {
  await getDatabase()
    .update(transactions)
    .set({ pendingAttempts: 0 })
    .where(and(
      eq(transactions.id, transactionId),
      eq(transactions.status, 'pending'),
    ));
}
