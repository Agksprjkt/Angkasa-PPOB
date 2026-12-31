import 'server-only';

import { and, eq } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { balanceLedger, invoices, transactions } from '@/lib/server/db/schema';
import { applyBalanceDelta } from '@/lib/server/wallet';
import { settleFlashSaleForTransaction } from '@/lib/server/flash-sales';
import { settleVoucherForTransaction } from '@/lib/server/vouchers';
import { mapDigiflazzStatus, type DigiflazzTransactionResponse } from '@/lib/digiflazz-protocol';
import { decideProviderRefundTarget } from '@/lib/orders/listener-reconciliation-core';
import { recordProductOutcome } from '@/lib/server/product-health';
import {
  sendWhatsAppTransactionFailed,
  sendWhatsAppTransactionSuccess,
} from '@/lib/server/whatsapp';
import { sendOrderStatusPush } from '@/lib/server/web-push';

// Applies a provider-confirmed final status once. The compare-and-set on
// `status = pending` keeps callbacks from applying refunds more than once.
export async function applyDigiflazzTransactionStatus(
  transactionId: string,
  response: DigiflazzTransactionResponse,
  expectedReferenceId?: string,
) {
  const status = mapDigiflazzStatus(response.status, response.rc);
  return applyProviderTransactionStatus(transactionId, {
    status,
    code: response.rc,
    message: response.message,
    sn: response.sn,
    trxId: response.trxId,
    vendorLabel: 'Digiflazz',
    expectedReferenceId,
  });
}

async function applyProviderTransactionStatus(
  transactionId: string,
  response: {
    status: 'success' | 'pending' | 'failed';
    code: string;
    message: string;
    sn?: string | null;
    trxId?: string;
    vendorLabel: string;
    expectedReferenceId?: string;
  },
) {
  const { status } = response;
  if (status === 'pending') return false;

  const vendorResponse = {
    code: response.code,
    message: response.message.slice(0, 500),
    rc: response.code,
    rawTime: new Date().toISOString(),
    ...(response.trxId ? { trxId: response.trxId } : {}),
  };

  let settledProductId: string | null = null;
  // Held in an object: an assignment inside the transaction callback is not
  // visible to control-flow analysis of a plain local.
  const notification: {
    userId?: string;
    invoiceId?: string;
    phone?: string;
    referenceId: string;
    productName: string;
    destination: string;
    amount: number;
    sn: string | null;
  } = {
    referenceId: '',
    productName: '',
    destination: '',
    amount: 0,
    sn: null,
  };
  const applied = await getDatabase().transaction(async (tx) => {
    const [updated] = await tx
      .update(transactions)
      .set({
        status,
        needsManualReview: false,
        manualReviewAt: null,
        sn: status === 'success' ? response.sn ?? null : null,
        vendorResponse,
        updatedAt: new Date(),
      })
      .where(and(
        eq(transactions.id, transactionId),
        eq(transactions.status, 'pending'),
        ...(response.expectedReferenceId ? [eq(transactions.referenceId, response.expectedReferenceId)] : []),
      ))
      .returning({
        id: transactions.id,
        userId: transactions.userId,
        customerPhone: transactions.customerPhone,
        productId: transactions.productId,
        amount: transactions.amount,
        referenceId: transactions.referenceId,
        productName: transactions.productName,
        destination: transactions.destination,
        paymentMethod: transactions.paymentMethod,
        invoiceId: transactions.invoiceId,
      });
    if (!updated) return false;
    if (updated.userId) {
      notification.userId = updated.userId;
      notification.invoiceId = updated.invoiceId ?? undefined;
    }
    settledProductId = updated.productId;
    // Only a guest QRIS order needs the message: a registered buyer already sees
    // the outcome in the dashboard, and a balance order is visible there too.
    if (!updated.userId && updated.customerPhone?.trim()) {
      notification.phone = updated.customerPhone.trim();
      notification.referenceId = updated.referenceId;
      notification.productName = updated.productName;
      notification.destination = updated.destination;
      notification.amount = updated.amount;
      notification.sn = status === 'success' ? response.sn ?? null : null;
    }

    await settleFlashSaleForTransaction(
      tx,
      transactionId,
      status === 'success' ? 'consumed' : 'released',
      new Date(),
    );
    await settleVoucherForTransaction(
      tx,
      transactionId,
      status === 'success' ? 'consumed' : 'released',
      new Date(),
    );

    if (updated.invoiceId) {
      // A QRIS invoice tracks fulfilment separately from the payment itself.
      await tx
        .update(invoices)
        .set({
          transactionStatus: status,
          sn: status === 'success' ? response.sn ?? null : null,
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, updated.invoiceId));
    }

    if (status === 'failed') {
      const refundTarget = decideProviderRefundTarget({
        paymentMethod: updated.paymentMethod,
        userId: updated.userId,
      });
      if (refundTarget === 'none') {
        throw new Error('Pending balance order has no owner to refund.');
      }
      if (refundTarget === 'wallet' && updated.userId) {
        if (updated.paymentMethod === 'listener' && updated.invoiceId) {
          const [invoice] = await tx.select({ environment: invoices.listenerEnvironment })
            .from(invoices).where(eq(invoices.id, updated.invoiceId)).limit(1);
          if (invoice?.environment !== 'production') return true;
        }
        // A wallet order is refunded to the wallet it came from; a paid QRIS order
        // of a registered buyer is credited instead of waiting for a bank transfer.
        const refundKey = updated.paymentMethod === 'balance'
          ? `refund:${updated.referenceId}`
          : `listener-refund:${updated.referenceId}`;
        const existingRefund = await tx
          .select({ id: balanceLedger.id })
          .from(balanceLedger)
          .where(eq(balanceLedger.idempotencyKey, refundKey))
          .limit(1);
        if (existingRefund[0]) return true;

        const walletResult = await applyBalanceDelta(tx, {
          idempotencyKey: refundKey,
          userId: updated.userId,
          type: 'credit',
          amount: updated.amount,
          reference: updated.referenceId,
          note: `Refund gagal ${response.vendorLabel} ${updated.productName}`,
        });
        if ('error' in walletResult) throw new Error(walletResult.error);
      }
      // A guest QRIS order was paid at the gateway and has no wallet to credit,
      // so its refund is a manual bank transfer. Flag the invoice for an admin.
      if (refundTarget === 'manual-bank' && updated.invoiceId) {
        await tx
          .update(invoices)
          .set({ paymentStatus: 'review', updatedAt: new Date() })
          .where(eq(invoices.id, updated.invoiceId));
      }
    }

    return true;
  });

  if (applied) {
    await recordProductOutcome(
      settledProductId,
      status === 'success'
        ? { ok: true }
        : { ok: false, rc: response.code, message: response.message },
    ).catch(() => undefined);

    if (notification.userId && notification.invoiceId) {
      await sendOrderStatusPush(notification.userId, status, notification.invoiceId).catch((error) => {
        console.error('[ORDER_PUSH_FAILED]', transactionId, error instanceof Error ? error.message : 'Unknown push error');
      });
    }

    // Best effort: a WhatsApp outage must never undo a settled order.
    if (notification.phone) {
      try {
        if (status === 'success') {
          await sendWhatsAppTransactionSuccess(notification.phone, {
            referenceId: notification.referenceId,
            productName: notification.productName,
            destination: notification.destination,
            amount: notification.amount,
            sn: notification.sn,
          });
        } else {
          await sendWhatsAppTransactionFailed(notification.phone, {
            referenceId: notification.referenceId,
            productName: notification.productName,
            destination: notification.destination,
            amount: notification.amount,
            refundedToBalance: false,
          });
        }
      } catch (error) {
        console.error(
          '[GUEST_ORDER_NOTIFY_FAILED]',
          notification.referenceId,
          error instanceof Error ? error.message : 'Unknown WhatsApp error',
        );
      }
    }
  }
  return applied;
}

