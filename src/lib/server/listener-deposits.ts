import 'server-only';

import { randomInt } from 'node:crypto';
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { deposits } from '@/lib/server/db/schema';
import { getListenerConfig } from '@/lib/server/integration-settings';
import { checkListenerPayment, createListenerPayment, ListenerPaymentError } from '@/lib/server/listener-payment';
import { applyBalanceDelta } from '@/lib/server/wallet';
import { matchesListenerDepositPayment } from '@/lib/deposit-validation';
import { QRIS_DEPOSIT_MAX_AMOUNT } from '../qris-policy';

export type ListenerDeposit = typeof deposits.$inferSelect;
type ListenerPayment = NonNullable<Awaited<ReturnType<typeof checkListenerPayment>>>;
export const listenerDepositReconciliationCooldownMs = 60_000;
const abandonedReservationMs = 25 * 60 * 60_000;

export function publicListenerDeposit(deposit: ListenerDeposit) {
  const {
    id, amount, type, paymentMethodLabel, status, adminNote, providerReference, qrCodeUrl,
    payableAmount, expiresAt, createdAt, listenerMethod, listenerEnvironment, listenerAccount,
  } = deposit;
  return {
    id, amount, type, paymentMethodLabel, status, adminNote, providerReference, qrCodeUrl,
    payableAmount, expiresAt, createdAt, listenerMethod, listenerEnvironment, listenerAccount,
  };
}

function pendingListenerDeposit(deposit: ListenerDeposit) {
  return and(
    eq(deposits.id, deposit.id),
    eq(deposits.type, 'listener'),
    eq(deposits.status, 'pending'),
  );
}

async function readDeposit(id: string) {
  const [deposit] = await getDatabase().select().from(deposits).where(eq(deposits.id, id)).limit(1);
  return deposit;
}

async function saveListenerPayment(deposit: ListenerDeposit, payment: ListenerPayment) {
  if (!matchesListenerDepositPayment(deposit, payment)) {
    throw new Error('LISTENER_DEPOSIT_PAYMENT_MISMATCH');
  }
  const now = new Date();
  const paid = payment.status === 'PAID';
  const expired = payment.status === 'EXPIRED';
  const [updated] = await getDatabase().transaction(async (tx) => {
    const rows = await tx.update(deposits).set({
      payableAmount: payment.amount,
      ...(payment.account ? { paymentMethodId: payment.account.id } : {}),
      expiresAt: new Date(payment.expiresAt),
      ...(payment.qrDataUrl ? { qrCodeUrl: payment.qrDataUrl } : {}),
      ...(payment.account ? { listenerAccount: payment.account } : {}),
      ...(paid ? {
        status: 'approved',
        adminNote: payment.environment === 'sandbox'
          ? 'Pembayaran sandbox AutoMutasi terverifikasi. Saldo tidak ditambahkan.'
          : 'Pembayaran diverifikasi otomatis oleh AutoMutasi.',
        reviewedAt: now,
      } : expired ? {
        status: 'rejected', adminNote: 'Pembayaran AutoMutasi kedaluwarsa.', reviewedAt: now,
      } : {}),
      updatedAt: now,
    }).where(and(
      pendingListenerDeposit(deposit),
      or(isNull(deposits.payableAmount), eq(deposits.payableAmount, payment.amount)),
    )).returning();
    if (rows[0] && paid && payment.environment === 'production') {
      const result = await applyBalanceDelta(tx, {
        idempotencyKey: `deposit-credit:${deposit.id}`,
        userId: deposit.userId,
        type: 'credit',
        amount: payment.amount,
        reference: deposit.id,
        note: 'Deposit AutoMutasi terverifikasi',
        updatedAt: now,
      });
      if ('error' in result) throw new Error(result.error);
    }
    return rows;
  });
  return updated ?? await readDeposit(deposit.id) ?? deposit;
}

export async function initiateListenerDeposit(
  deposit: ListenerDeposit,
  config: Awaited<ReturnType<typeof getListenerConfig>>,
  reservedNow: boolean,
) {
  if (deposit.status !== 'pending' || deposit.expiresAt !== null) return deposit;
  const invoiceId = deposit.providerReference;
  const method = deposit.listenerMethod;
  if (!invoiceId || !method || config.environment !== deposit.listenerEnvironment) {
    throw new Error('LISTENER_DEPOSIT_CONFIG_MISMATCH');
  }
  let current = deposit;
  if (!reservedNow) {
    const now = new Date();
    const [claimed] = await getDatabase().update(deposits).set({ updatedAt: now }).where(and(
      pendingListenerDeposit(deposit),
      isNull(deposits.expiresAt),
      eq(deposits.updatedAt, deposit.updatedAt),
      lt(deposits.updatedAt, new Date(now.getTime() - listenerDepositReconciliationCooldownMs)),
    )).returning({ id: deposits.id });
    if (!claimed) return await readDeposit(deposit.id) ?? deposit;
    current = await readDeposit(deposit.id) ?? deposit;
  }
  if (current.listenerMethod === 'qris' && current.amount > QRIS_DEPOSIT_MAX_AMOUNT) {
    throw new Error('QRIS_DEPOSIT_LIMIT_EXCEEDED');
  }
  if (current.payableAmount === null) {
    const [reserved] = await getDatabase().update(deposits).set({
      payableAmount: current.amount + randomInt(1, 1_000),
      updatedAt: new Date(),
    }).where(and(
      pendingListenerDeposit(current),
      isNull(deposits.expiresAt),
      isNull(deposits.payableAmount),
    )).returning();
    if (!reserved) return await readDeposit(current.id) ?? current;
    current = reserved;
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const uniqueCode = current.payableAmount! - current.amount;
    try {
      const payment = await createListenerPayment(config, {
        invoiceId,
        amount: current.amount,
        uniqueCode,
        method,
        ...(current.paymentMethodId ? { accountId: current.paymentMethodId } : {}),
      });
      return saveListenerPayment(current, payment);
    } catch (error) {
      if (!(error instanceof ListenerPaymentError) ||
        error.code !== 'LISTENER_UNIQUE_AMOUNT_CONFLICT' || attempt === 4) throw error;

      let nextCode = randomInt(1, 1_000);
      while (nextCode === uniqueCode) nextCode = randomInt(1, 1_000);
      const [updated] = await getDatabase().update(deposits).set({
        payableAmount: current.amount + nextCode,
        updatedAt: new Date(),
      }).where(and(
        pendingListenerDeposit(current),
        isNull(deposits.expiresAt),
        eq(deposits.payableAmount, current.payableAmount!),
      )).returning();
      if (!updated) return await readDeposit(current.id) ?? current;
      current = updated;
    }
  }
  return current;
}

export async function refreshListenerDeposit(id: string, force = false) {
  let deposit = await readDeposit(id);
  if (!deposit || deposit.type !== 'listener' || deposit.status !== 'pending') return deposit;
  const providerReference = deposit.providerReference;
  const environment = deposit.listenerEnvironment;
  if (!providerReference || !environment) throw new Error('LISTENER_DEPOSIT_REFERENCE_MISSING');

  const db = getDatabase();
  if (!force) {
    const now = new Date();
    if (now.getTime() - deposit.updatedAt.getTime() < listenerDepositReconciliationCooldownMs) return deposit;
    const [claimed] = await db.update(deposits).set({ updatedAt: now }).where(and(
      pendingListenerDeposit(deposit),
      eq(deposits.updatedAt, deposit.updatedAt),
      lt(deposits.updatedAt, new Date(now.getTime() - listenerDepositReconciliationCooldownMs)),
    )).returning({ id: deposits.id });
    if (!claimed) return await readDeposit(id) ?? deposit;
    deposit = await readDeposit(id) ?? deposit;
  }

  const config = await getListenerConfig(environment);
  const payment = await checkListenerPayment(config, providerReference);
  if (payment) return saveListenerPayment(deposit, payment);
  if (deposit.expiresAt !== null || force) return deposit;
  if (Date.now() - deposit.createdAt.getTime() < abandonedReservationMs) {
    return initiateListenerDeposit(deposit, config, true);
  }

  // ponytail: LISTENER TTL is at most 24 hours; only reject missing orders after 25 hours without a create attempt and a fresh 404.
  const now = new Date();
  const [expired] = await db.update(deposits).set({
    status: 'rejected', adminNote: 'Pembuatan pembayaran AutoMutasi kedaluwarsa.', reviewedAt: now, updatedAt: now,
  }).where(and(
    pendingListenerDeposit(deposit),
    isNull(deposits.expiresAt),
    eq(deposits.updatedAt, deposit.updatedAt),
  )).returning();
  return expired ?? await readDeposit(id) ?? deposit;
}
