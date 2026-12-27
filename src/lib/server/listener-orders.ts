import 'server-only';

import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { createDigiflazzTransaction } from '@/lib/digiflazz';
import {
  buildDigiflazzCustomerNo,
  mapDigiflazzStatus,
  readDigiflazzTransactionResponse,
} from '@/lib/digiflazz-protocol';
import { getDatabase } from '@/lib/server/db/client';
import { getDigiflazzConfig, getListenerConfig } from '@/lib/server/integration-settings';
import { checkListenerPayment } from '@/lib/server/listener-payment';
import { reconcileListenerOrder } from '@/lib/server/orders/reconcile-listener-order';
import { invoices, transactions, users } from '@/lib/server/db/schema';
import { applyBalanceDelta } from '@/lib/server/wallet';
import { applyDigiflazzTransactionStatus } from '@/lib/server/orders/apply-digiflazz-status';
import { createOrderCode } from '@/lib/order-codes';
import {
  expireFlashSaleReservationForInvoice,
  settleFlashSaleReservation,
} from '@/lib/server/flash-sales';
import { expireVoucherForInvoice, settleVoucherUsage } from '@/lib/server/vouchers';

export async function refreshListenerOrder(invoiceId: string) {
  const db = getDatabase();
  let invoice = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1).then((rows) => rows[0]);
  if (!invoice || invoice.paymentMethod !== 'listener') return null;
  let transaction = await db.select().from(transactions).where(eq(transactions.invoiceId, invoice.id)).limit(1).then((rows) => rows[0]);
  if (invoice.paymentStatus === 'paid' && transaction?.status === 'pending') {
    // The QRIS payment landed but the vendor has not settled the order yet. Ask
    // the provider for the final status instead of leaving the buyer on
    // "Menunggu" forever; the cooldown inside keeps polling cheap.
    try {
      await reconcileListenerOrder(invoice.id);
    } catch (error) {
      console.error(
        '[LISTENER_ORDER_RECONCILIATION_FAILED]',
        invoice.id,
        error instanceof Error ? error.message : 'Unknown reconciliation error',
      );
    }
    invoice = await db.select().from(invoices).where(eq(invoices.id, invoice.id)).limit(1)
      .then((rows) => rows[0]) ?? invoice;
    transaction = await db.select().from(transactions).where(eq(transactions.invoiceId, invoice.id)).limit(1)
      .then((rows) => rows[0]);
    return { invoice, transaction, paymentCheckError: null, listenerPayment: null };
  }
  if (invoice.paymentStatus !== 'unpaid' || !invoice.providerReference) {
    return { invoice, transaction, paymentCheckError: null, listenerPayment: null };
  }

  const payment = await checkListenerPayment(await getListenerConfig(invoice.listenerEnvironment ?? undefined), invoice.id);
  if (!payment) return { invoice, transaction, paymentCheckError: 'PAYMENT_INITIALIZING', listenerPayment: null };
  if (
    payment.environment !== invoice.listenerEnvironment ||
    payment.method !== invoice.listenerMethod ||
    payment.baseAmount !== invoice.totalPay ||
    payment.amount !== (invoice.payableAmount ?? invoice.totalPay) ||
    !Number.isSafeInteger(payment.uniqueCode) || payment.uniqueCode < 0 || payment.uniqueCode > 999 ||
    payment.amount - invoice.totalPay !== payment.uniqueCode ||
    (invoice.listenerMethod === 'account' && payment.account?.id !== invoice.listenerAccount?.id)
  ) {
    const [review] = await db.update(invoices).set({ paymentStatus: 'review', updatedAt: new Date() })
      .where(and(eq(invoices.id, invoice.id), eq(invoices.paymentStatus, 'unpaid'))).returning();
    return { invoice: review ?? invoice, transaction, paymentCheckError: 'PAYMENT_AMOUNT_MISMATCH', listenerPayment: payment };
  }
  if (payment.status === 'PENDING' && invoice.expiresAt > new Date()) {
    return { invoice, transaction, paymentCheckError: null, listenerPayment: payment };
  }
  if (payment.status === 'EXPIRED' || payment.status === 'PENDING') {
    const now = new Date();
    const [expired] = await db.transaction(async (tx) => {
      const [updated] = await tx.update(invoices).set({ paymentStatus: 'expired', updatedAt: now })
        .where(and(eq(invoices.id, invoice!.id), eq(invoices.paymentStatus, 'unpaid'))).returning();
      if (updated) {
        await expireFlashSaleReservationForInvoice(tx, updated.id, now);
        await expireVoucherForInvoice(tx, updated.id, now);
      }
      return [updated];
    });
    return { invoice: expired ?? invoice, transaction, paymentCheckError: null, listenerPayment: payment };
  }

  const now = new Date();
  const claimed = await db.transaction(async (tx) => {
    const [updatedInvoice] = await tx.update(invoices).set({
      paymentStatus: 'paid',
      transactionStatus: 'processing',
      updatedAt: now,
    }).where(and(
      eq(invoices.id, invoice!.id),
      eq(invoices.paymentStatus, 'unpaid'),
      eq(invoices.transactionStatus, 'pending'),
    )).returning();
    if (!updatedInvoice) return null;
    const uniqueCode = payment.amount - updatedInvoice.totalPay;
    if (payment.environment === 'production' && updatedInvoice.userId && uniqueCode > 0) {
      const [owner] = await tx.select({ role: users.role }).from(users)
        .where(eq(users.id, updatedInvoice.userId)).limit(1);
      if (owner?.role === 'user') {
        const credit = await applyBalanceDelta(tx, {
          idempotencyKey: `listener-unique-credit:${updatedInvoice.id}`,
          userId: updatedInvoice.userId,
          type: 'credit',
          amount: uniqueCode,
          reference: updatedInvoice.id,
          note: `Kode unik pembayaran ${updatedInvoice.invoiceNumber}`,
          updatedAt: now,
        });
        if ('error' in credit) throw new Error(credit.error);
      }
    }
    const [createdTransaction] = await tx.insert(transactions).values({
      id: randomUUID(),
      referenceId: createOrderCode('PAY'),
      idempotencyKey: `invoice:${invoice!.id}`,
      invoiceId: invoice!.id,
      userId: invoice!.userId,
      customerPhone: invoice!.customerPhone,
      productId: invoice!.productId,
      productName: invoice!.productName,
      category: invoice!.category,
      operator: invoice!.operator,
      destination: invoice!.destination,
      serverZoneId: invoice!.serverZoneId,
      customerName: invoice!.customerName,
      amount: invoice!.totalPay,
      profit: invoice!.productPrice - invoice!.basePrice,
      status: 'pending',
      paymentMethod: 'listener',
    }).returning();
    if (!createdTransaction) throw new Error('PAID_ORDER_TRANSACTION_CREATE_FAILED');
    await settleFlashSaleReservation(tx, { invoiceId: invoice!.id }, 'consumed', now);
    await settleVoucherUsage(tx, { invoiceId: invoice!.id }, 'consumed', now);
    return { invoice: updatedInvoice, transaction: createdTransaction };
  });
  if (claimed) {
    return { ...(await submitPaidOrder(claimed.invoice, claimed.transaction)), paymentCheckError: null, listenerPayment: payment };
  }
  invoice = await db.select().from(invoices).where(eq(invoices.id, invoice.id)).limit(1).then((rows) => rows[0]) ?? invoice;
  transaction = await db.select().from(transactions).where(eq(transactions.invoiceId, invoice.id)).limit(1).then((rows) => rows[0]);
  return { invoice, transaction, paymentCheckError: null, listenerPayment: payment };
}

export async function submitPaidOrder(
  invoice: typeof invoices.$inferSelect,
  transaction: typeof transactions.$inferSelect,
) {
  try {
    const config = await getDigiflazzConfig();
    if (
      !config.username ||
      !config.apiKey ||
      (config.mode !== 'sandbox' && config.mode !== 'production') ||
      (config.mode === 'production' && (!config.enableRealTransactions || invoice.listenerEnvironment !== 'production'))
    ) {
      throw new Error('DIGIFLAZZ_NOT_READY_AFTER_PAYMENT');
    }

    const response: unknown = await createDigiflazzTransaction(
      { username: config.username, apiKey: config.apiKey, mode: config.mode },
      {
        buyerSkuCode: invoice.vendorCode,
        customerNo: buildDigiflazzCustomerNo(invoice.destination, invoice.serverZoneId).customerNo,
        refId: transaction.referenceId,
      },
    );
    const provider = readDigiflazzTransactionResponse(response);
    if (!provider || provider.refId !== transaction.referenceId) {
      throw new Error('DIGIFLAZZ_RESPONSE_UNCLEAR');
    }

    const status = mapDigiflazzStatus(provider.status, provider.rc);
    if (status !== 'pending') {
      await applyDigiflazzTransactionStatus(transaction.id, provider);
      const db = getDatabase();
      const [updatedInvoice] = await db.select().from(invoices).where(eq(invoices.id, invoice.id)).limit(1);
      const [updatedTransaction] = await db.select().from(transactions).where(eq(transactions.id, transaction.id)).limit(1);
      if (!updatedInvoice || !updatedTransaction) throw new Error('PAID_ORDER_STATUS_SAVE_FAILED');
      return { invoice: updatedInvoice, transaction: updatedTransaction };
    }
    const vendorResponse = {
      code: provider.rc.slice(0, 100),
      message: provider.message.slice(0, 500),
      rc: provider.rc.slice(0, 100),
      rawTime: new Date().toISOString(),
      ...(provider.trxId ? { trxId: provider.trxId } : {}),
    };
    const db = getDatabase();
    const [updatedTransaction] = await db.update(transactions).set({
      vendorResponse,
      updatedAt: new Date(),
    }).where(and(eq(transactions.id, transaction.id), eq(transactions.status, 'pending'))).returning();
    if (!updatedTransaction) throw new Error('DIGIFLAZZ_TRANSACTION_SAVE_FAILED');

    const [updatedInvoice] = await db.update(invoices).set({
      transactionStatus: 'processing',
      updatedAt: new Date(),
    }).where(and(eq(invoices.id, invoice.id), eq(invoices.transactionStatus, 'processing'))).returning();
    if (!updatedInvoice) {
      const [latestInvoice] = await db.select().from(invoices).where(eq(invoices.id, invoice.id)).limit(1);
      const [latestTransaction] = await db.select().from(transactions).where(eq(transactions.id, transaction.id)).limit(1);
      return { invoice: latestInvoice ?? invoice, transaction: latestTransaction ?? updatedTransaction };
    }

    return { invoice: updatedInvoice, transaction: updatedTransaction };
  } catch (error) {
    console.error(
      '[PAID_ORDER_VENDOR_OUTCOME_UNCLEAR]',
      error instanceof Error ? error.message : 'Unknown Digiflazz error',
    );
    const db = getDatabase();
    const vendorResponse = {
      code: 'OUTCOME_UNCLEAR',
      message: 'Pembayaran diterima; hasil vendor belum dapat dipastikan.',
      rc: 'OUTCOME_UNCLEAR',
      rawTime: new Date().toISOString(),
    };
    const [updatedTransaction] = await db.update(transactions).set({
      vendorResponse,
      ...(invoice.userId ? {} : { needsManualReview: true, manualReviewAt: new Date() }),
      pendingAttempts: sql`${transactions.pendingAttempts} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(transactions.id, transaction.id), eq(transactions.status, 'pending'))).returning();
    const [updatedInvoice] = await db.select().from(invoices).where(eq(invoices.id, invoice.id)).limit(1);
    const latestTransaction = updatedTransaction ?? await db.select().from(transactions)
      .where(eq(transactions.id, transaction.id)).limit(1).then((rows) => rows[0]);
    if (!latestTransaction || !updatedInvoice) throw new Error('PAID_ORDER_STATUS_SAVE_FAILED');
    return { invoice: updatedInvoice, transaction: latestTransaction };
  }
}

export async function cancelUnpaidInvoice(invoiceId: string) {
  const db = getDatabase();
  const now = new Date();
  const cancelled = await db.transaction(async (tx) => {
    const [updated] = await tx.update(invoices).set({ paymentStatus: 'expired', updatedAt: now })
      .where(and(
        eq(invoices.id, invoiceId),
        eq(invoices.paymentStatus, 'unpaid'),
        eq(invoices.transactionStatus, 'pending'),
      )).returning();
    if (!updated) return null;
    await expireFlashSaleReservationForInvoice(tx, updated.id, now);
    await expireVoucherForInvoice(tx, updated.id, now);
    return updated;
  });
  if (cancelled) return cancelled;
  return db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1)
    .then((rows) => rows[0] ?? null);
}
