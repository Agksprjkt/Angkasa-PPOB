import { randomUUID } from 'node:crypto';
import { and, eq, gte, or, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { createDigiflazzTransaction } from '@/lib/digiflazz';
import { getDatabase } from '@/lib/server/db/client';
import { getDigiflazzConfig } from '@/lib/server/integration-settings';
import { balanceLedger, products, transactions, users, telegramJobs } from '@/lib/server/db/schema';
import { applyBalanceDelta } from '@/lib/server/wallet';
import { createOrderCode } from '@/lib/order-codes';
import { isOrderableVendor } from '@/lib/vendor-registry';
import {
  buildDigiflazzCustomerNo,
  mapDigiflazzStatus,
  readDigiflazzTransactionResponse,
} from '@/lib/digiflazz-protocol';

type RetryHistory = NonNullable<
  NonNullable<typeof transactions.$inferSelect.vendorResponse>['retryHistory']
>;

function transactionResponse(
  response: NonNullable<typeof transactions.$inferSelect.vendorResponse>,
  history: RetryHistory,
  code: string,
  message: string,
  rc: string,
) {
  return {
    ...response,
    code,
    message: message.slice(0, 500),
    rc,
    rawTime: new Date().toISOString(),
    retryHistory: history,
  };
}

export async function retryAdminTransaction(actorId: string, transactionId: string, expected?: { referenceId: string; amount: number; updatedAt: string }, source: 'dashboard' | 'telegram' = 'dashboard') {
  const [actor] = await getDatabase().select({ role: users.role }).from(users).where(eq(users.id, actorId)).limit(1);
  if (actor?.role !== 'admin') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const db = getDatabase();
  const original = await db
    .select()
    .from(transactions)
    .where(eq(transactions.id, transactionId))
    .limit(1)
    .then((rows) => rows[0]);
  if (!original) return NextResponse.json({ error: 'TRANSACTION_NOT_FOUND' }, { status: 404 });
  if (original.status !== 'failed') {
    return NextResponse.json({ error: 'ONLY_FAILED_TRANSACTIONS_CAN_BE_RETRIED' }, { status: 409 });
  }
  if (original.paymentMethod !== 'balance' || !original.userId) {
    return NextResponse.json({ error: 'RETRY_REQUIRES_A_WALLET_TRANSACTION' }, { status: 409 });
  }
  const userId = original.userId;
  if (original.billInquiryId) return NextResponse.json({ error: 'POSTPAID_RETRY_NOT_SUPPORTED' }, { status: 409 });

  let config: Awaited<ReturnType<typeof getDigiflazzConfig>>;
  try {
    config = await getDigiflazzConfig();
  } catch (error) {
    console.error(
      '[ADMIN_TRANSACTION_RETRY_SETTINGS_FAILED]',
      error instanceof Error ? error.message : 'Unknown settings error',
    );
    return NextResponse.json({ error: 'VENDOR_SETTINGS_UNAVAILABLE' }, { status: 503 });
  }
  if (
    !config.username ||
    !config.apiKey ||
    (config.mode !== 'sandbox' && config.mode !== 'production')
  ) {
    return NextResponse.json({ error: 'VENDOR_NOT_CONFIGURED' }, { status: 503 });
  }
  const mode = config.mode === 'sandbox' ? 'sandbox' : 'production';
  if (mode === 'production' && !config.enableRealTransactions) {
    return NextResponse.json({ error: 'PRODUCTION_TRANSACTIONS_DISABLED' }, { status: 503 });
  }

  const product = await db
    .select()
    .from(products)
    .where(and(eq(products.id, original.productId), eq(products.status, 'active')))
    .limit(1)
    .then((rows) => rows[0]);
  if (!product || !isOrderableVendor(product.vendor)) {
    return NextResponse.json({ error: 'RETRY_PRODUCT_UNAVAILABLE' }, { status: 409 });
  }
  // Manual retry re-charges the buyer and re-sends the order. Only Digiflazz
  // fulfillment remains supported; retired-vendor products cannot be retried.
  if (product.vendor !== 'Digiflazz') {
    return NextResponse.json(
      {
        error: 'RETRY_NOT_SUPPORTED_FOR_VENDOR',
        message: 'Produk dari vendor yang sudah dihentikan tidak dapat dikirim ulang.',
      },
      { status: 409 },
    );
  }
  if (!Number.isSafeInteger(original.amount) || original.amount <= 0) {
    return NextResponse.json({ error: 'INVALID_TRANSACTION_AMOUNT' }, { status: 409 });
  }

  if (expected && (expected.referenceId !== original.referenceId || expected.amount !== original.amount || expected.updatedAt !== original.updatedAt.toISOString())) return NextResponse.json({ error: 'TRANSACTION_STATE_CHANGED' }, { status: 409 });
  if (original.needsManualReview) return NextResponse.json({ error: 'MANUAL_REVIEW_REQUIRED' }, { status: 409 });
  const previousReference = original.referenceId;
  const referenceId = createOrderCode('PAY');
  const attemptedAt = new Date();
  const history: RetryHistory = [
    ...(original.vendorResponse?.retryHistory ?? []),
    {
      referenceId: previousReference,
      attemptedAt: original.updatedAt.toISOString(),
      status: original.status,
      adminId: actorId,
      code: original.vendorResponse?.code,
      message: original.vendorResponse?.message,
      rc: original.vendorResponse?.rc,
    },
    {
      referenceId,
      attemptedAt: attemptedAt.toISOString(),
      status: 'pending',
      adminId: actorId,
    },
  ];
  const legacyGameDestination = original.category === 'game' && !original.serverZoneId
    ? original.destination.match(/^(.*) \(([^()]*)\)$/)
    : null;
  const serverZoneId = original.serverZoneId ?? legacyGameDestination?.[2];
  const destination = legacyGameDestination?.[1] ?? original.destination;
  const customerNo = buildDigiflazzCustomerNo(destination, serverZoneId).customerNo;
  const createRetryResponse = (
    code: string,
    message: string,
    rc: string,
  ): NonNullable<typeof transactions.$inferSelect.vendorResponse> => ({
    ...transactionResponse(
      original.vendorResponse ?? { code: '', message: '', rc: '', rawTime: '' },
      history,
      code,
      message,
      rc,
    ),
    reconciliation: {
      buyerSkuCode: product.vendorCode,
      customerNo,
      mode,
    },
  });

  try {
    const claimed = await db.transaction(async (tx) => {
      const current = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, transactionId))
        .limit(1)
        .then((rows) => rows[0]);
      if (!current || current.status !== 'failed' || current.referenceId !== previousReference) {
        return { error: 'TRANSACTION_STATE_CHANGED' as const };
      }

      const refund = await tx.select({ id: balanceLedger.id }).from(balanceLedger).where(and(eq(balanceLedger.reference, previousReference), eq(balanceLedger.type, 'credit'), eq(balanceLedger.amount, original.amount), eq(balanceLedger.userId, userId), or(eq(balanceLedger.idempotencyKey, `refund:${previousReference}`), eq(balanceLedger.idempotencyKey, `retry-refund:${previousReference}`)))).limit(1);
      if (!refund[0]) return { error: 'TRANSACTION_NOT_REFUNDED' as const };
      const debit = await tx
        .update(users)
        .set({
          balance: sql`${users.balance} - ${original.amount}`,
          updatedAt: attemptedAt,
        })
        .where(and(eq(users.id, userId), gte(users.balance, original.amount)))
        .returning({ balance: users.balance });
      if (!debit[0]) return { error: 'INSUFFICIENT_USER_BALANCE' as const };

      const balanceAfter = debit[0].balance;
      await tx.insert(balanceLedger).values({
        id: randomUUID(),
        idempotencyKey: `retry-debit:${referenceId}`,
        userId,
        actorId: actorId,
        type: 'debit',
        amount: original.amount,
        balanceBefore: balanceAfter + original.amount,
        balanceAfter,
        reference: referenceId,
        note: `Retry transaksi ${previousReference} oleh admin`,
      });

      const [updated] = await tx
        .update(transactions)
        .set({
          referenceId,
          status: 'pending',
          sn: null,
          vendorResponse: createRetryResponse(
            'RETRY_PENDING',
            'Retry dikirim oleh admin; menunggu hasil vendor.',
            'RETRY_PENDING',
          ),
          updatedAt: attemptedAt,
        })
        .where(and(eq(transactions.id, transactionId), eq(transactions.status, 'failed'), eq(transactions.referenceId, previousReference), eq(transactions.updatedAt, original.updatedAt)))
        .returning();
      if (!updated) throw new Error('Failed to claim transaction for retry');
      await tx.insert(telegramJobs).values({ id: 'retry-audit:' + referenceId, kind: 'audit', status: 'done', availableAt: attemptedAt, payload: JSON.stringify({ actorId, source, transactionId, previousReference, referenceId, amount: original.amount, outcome: 'pending' }) });
      return { transaction: updated };
    });

    if ('error' in claimed) {
      return NextResponse.json({ error: claimed.error }, { status: 409 });
    }

    let response: unknown;
    try {
      response = await createDigiflazzTransaction(
        { username: config.username, apiKey: config.apiKey, mode },
        { buyerSkuCode: product.vendorCode, customerNo, refId: referenceId },
      );
    } catch (error) {
      console.error(
        '[ADMIN_TRANSACTION_RETRY_OUTCOME_UNCLEAR]',
        error instanceof Error ? error.message : 'Unknown provider error',
      );
      await db
        .update(transactions)
        .set({
          vendorResponse: createRetryResponse(
            'RETRY_OUTCOME_UNCLEAR',
            'Hasil retry belum dapat dipastikan; periksa status vendor sebelum mencoba lagi.',
            'RETRY_OUTCOME_UNCLEAR',
          ),
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.id, transactionId), eq(transactions.referenceId, referenceId), eq(transactions.status, 'pending')));
      return NextResponse.json({ error: 'RETRY_OUTCOME_UNCLEAR' }, { status: 202 });
    }

    const provider = readDigiflazzTransactionResponse(response);
    if (!provider || provider.refId !== referenceId) {
      history[history.length - 1] = {
        ...history[history.length - 1],
        code: 'RETRY_OUTCOME_UNCLEAR',
        message: 'Respons vendor tidak dapat dipastikan; periksa status vendor.',
      };
      await db
        .update(transactions)
        .set({
          vendorResponse:           createRetryResponse(
            'RETRY_OUTCOME_UNCLEAR',
            'Hasil retry belum dapat dipastikan; periksa status vendor sebelum mencoba lagi.',
            'RETRY_OUTCOME_UNCLEAR',
          ),
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.id, transactionId), eq(transactions.referenceId, referenceId), eq(transactions.status, 'pending')));
      return NextResponse.json({ error: 'RETRY_OUTCOME_UNCLEAR' }, { status: 202 });
    }

    const status = mapDigiflazzStatus(provider.status, provider.rc);
    const vendorResponse = createRetryResponse(
      provider.rc,
      provider.message,
      provider.rc,
    );
    history[history.length - 1] = {
      ...history[history.length - 1],
      status,
      code: provider.rc,
      message: provider.message.slice(0, 500),
      rc: provider.rc,
    };
    vendorResponse.retryHistory = history;

    const updated = status === 'failed'
      ? await db.transaction(async (tx) => {
          const [settled] = await tx.update(transactions)
            .set({ status, vendorResponse, updatedAt: new Date() })
            .where(and(eq(transactions.id, transactionId), eq(transactions.referenceId, referenceId), eq(transactions.status, 'pending'))).returning();
          if (!settled) return undefined;
          const walletResult = await applyBalanceDelta(tx, {
            idempotencyKey: `refund:${referenceId}`, userId, actorId, type: 'credit',
            amount: original.amount, reference: referenceId, note: 'Refund retry gagal',
          });
          if ('error' in walletResult) throw new Error(walletResult.error);
          return settled;
        })
      : await db
          .update(transactions)
          .set({
            status,
            sn: status === 'success' ? provider.sn ?? null : null,
            vendorResponse,
            updatedAt: new Date(),
          })
          .where(and(eq(transactions.id, transactionId), eq(transactions.referenceId, referenceId), eq(transactions.status, 'pending')))
          .returning()
          .then((rows) => rows[0]);

    if (!updated) {
      console.error('[ADMIN_TRANSACTION_RETRY_SAVE_FAILED]', transactionId);
      return NextResponse.json({ error: 'RETRY_RESULT_COULD_NOT_BE_SAVED' }, { status: 503 });
    }
    await db.update(telegramJobs).set({ payload: JSON.stringify({ actorId, source, transactionId, previousReference, referenceId, amount: original.amount, outcome: status }) }).where(eq(telegramJobs.id, 'retry-audit:' + referenceId));
    return NextResponse.json({ transaction: updated }, { status: status === 'pending' ? 202 : 200 });
  } catch (error) {
    console.error(
      '[ADMIN_TRANSACTION_RETRY_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return NextResponse.json({ error: 'TRANSACTION_RETRY_FAILED' }, { status: 503 });
  }
}
