import { randomInt, randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { parseDepositAmount } from '@/lib/deposit-validation';
import { hasVerifiedAccountContact } from '@/lib/account-verification';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { deposits, users } from '@/lib/server/db/schema';
import { getActivePaymentGateway, getListenerConfig } from '@/lib/server/integration-settings';
import { initiateListenerDeposit, publicListenerDeposit } from '@/lib/server/listener-deposits';
import { ListenerPaymentError, listListenerAccounts } from '@/lib/server/listener-payment';
import { consumeRateLimit } from '@/lib/server/rate-limit';
import { QRIS_DEPOSIT_MAX_AMOUNT } from '@/lib/qris-policy';

export const runtime = 'nodejs';

const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const headers = { 'Cache-Control': 'private, no-store' };

async function getActiveListenerConfig() {
  if (await getActivePaymentGateway() !== 'listener') return null;
  const config = await getListenerConfig();
  return config.enabled && config.origin && config.apiKey ? config : null;
}

export async function GET(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers });
  try {
    const config = await getActiveListenerConfig();
    if (config) {
      const qrisAvailable = /^\d{4}$/.test(config.qrisId ?? '');
      const accounts = await listListenerAccounts(config).catch(() => []);
      return NextResponse.json({ available: qrisAvailable || accounts.length > 0, qrisAvailable, accounts }, { headers });
    }
  } catch {
    console.error('[USER_LISTENER_DEPOSIT_AVAILABILITY_FAILED]');
  }
  return NextResponse.json({ available: false, qrisAvailable: false, accounts: [] }, { headers });
}

export async function POST(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers });
  if (Number(request.headers.get('content-length') ?? 0) > 4_096) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413, headers });
  }
  const userId = session.user.id;
  const db = getDatabase();
  const [owner] = await db.select({
    emailVerified: users.emailVerified,
    phoneNumberVerified: users.phoneNumberVerified,
  })
    .from(users).where(eq(users.id, userId)).limit(1);
  if (!owner || !hasVerifiedAccountContact(owner)) {
    return NextResponse.json({ error: 'ACCOUNT_VERIFICATION_REQUIRED' }, { status: 403, headers });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400, headers });
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload) ||
    Object.keys(payload).some((key) => !['amount', 'idempotencyKey', 'paymentMethod', 'accountId'].includes(key))) {
    return NextResponse.json({ error: 'INVALID_DEPOSIT_REQUEST' }, { status: 400, headers });
  }
  const body = payload as Record<string, unknown>;
  const amount = parseDepositAmount(body.amount);
  const { idempotencyKey: requestKey, paymentMethod, accountId } = body;
  if (amount === null || typeof requestKey !== 'string' || !uuidPattern.test(requestKey) ||
    (paymentMethod !== 'qris' && paymentMethod !== 'account') ||
    (accountId !== undefined && (paymentMethod !== 'account' || typeof accountId !== 'string' ||
      !accountId.length || accountId.length > 128 || accountId.trim() !== accountId))) {
    return NextResponse.json({ error: 'INVALID_DEPOSIT_REQUEST' }, { status: 400, headers });
  }
  if (paymentMethod === 'qris' && amount > QRIS_DEPOSIT_MAX_AMOUNT) {
    return NextResponse.json({ error: 'QRIS_DEPOSIT_LIMIT_EXCEEDED' }, { status: 400, headers });
  }
  const idempotencyKey = `listener:${userId}:${requestKey.toLowerCase()}`;
  const readExisting = async () => {
    const [deposit] = await db.select().from(deposits).where(and(
      eq(deposits.idempotencyKey, idempotencyKey), eq(deposits.userId, userId), eq(deposits.type, 'listener'),
    )).limit(1);
    return deposit;
  };

  try {
    let deposit = await readExisting();
    const conflicts = (row: typeof deposit) => row && (row.amount !== amount || row.listenerMethod !== paymentMethod ||
      (accountId !== undefined && row.paymentMethodId !== accountId));
    if (conflicts(deposit)) {
      return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409, headers });
    }
    if (deposit && (deposit.status !== 'pending' || deposit.expiresAt !== null)) {
      return NextResponse.json({ deposit: publicListenerDeposit(deposit) }, { headers });
    }
    if (await consumeRateLimit(`ppob:rate:deposit-create:user:${userId}`, 10, 10 * 60_000) === false) {
      return NextResponse.json({ error: 'DEPOSIT_RATE_LIMITED' }, { status: 429, headers });
    }
    const config = await getActiveListenerConfig();
    if (!config || (paymentMethod === 'qris' && !/^\d{4}$/.test(config.qrisId ?? ''))) {
      return NextResponse.json({ error: 'LISTENER_NOT_CONFIGURED' }, { status: 503, headers });
    }
    if (deposit && deposit.listenerEnvironment !== config.environment) {
      return NextResponse.json({ deposit: publicListenerDeposit(deposit) }, { status: 202, headers });
    }

    let reservedNow = false;
    if (!deposit) {
      const selectedAccountId = paymentMethod === 'account' ? accountId ?? null : null;
      const id = randomUUID();
      const [reserved] = await db.insert(deposits).values({
        id, userId, amount, payableAmount: amount + randomInt(1, 1_000),
        type: 'listener', providerReference: id, idempotencyKey,
        paymentMethodId: selectedAccountId,
        paymentMethodLabel: paymentMethod === 'qris' ? 'QRIS Otomatis (AutoMutasi)' : 'Transfer Bank (AutoMutasi)',
        listenerMethod: paymentMethod, listenerEnvironment: config.environment, proofUrl: '',
      }).onConflictDoNothing({ target: deposits.idempotencyKey }).returning();
      reservedNow = !!reserved;
      deposit = reserved ?? await readExisting();
      if (!deposit) throw new Error('LISTENER_DEPOSIT_RESERVATION_FAILED');
      if (conflicts(deposit) || deposit.paymentMethodId !== selectedAccountId) {
        return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409, headers });
      }
      if (deposit.listenerEnvironment !== config.environment) {
        return NextResponse.json({ deposit: publicListenerDeposit(deposit) }, { status: 202, headers });
      }
    }

    try {
      deposit = await initiateListenerDeposit(deposit, config, reservedNow);
    } catch (error) {
      if (error instanceof ListenerPaymentError && error.code === 'LISTENER_UNIQUE_AMOUNT_CONFLICT') {
        const latest = await readExisting();
        return NextResponse.json({
          error: 'LISTENER_UNIQUE_AMOUNT_UNAVAILABLE',
          ...(latest ? { deposit: publicListenerDeposit(latest) } : {}),
        }, { status: 503, headers });
      }
      if (reservedNow && error instanceof ListenerPaymentError &&
        (error.code === 'LISTENER_REJECTED' || error.code === 'LISTENER_ACCOUNT_REQUIRED')) {
        const now = new Date();
        const [rejected] = await db.update(deposits).set({
          status: 'rejected', adminNote: 'Pembuatan pembayaran ditolak oleh AutoMutasi.', reviewedAt: now, updatedAt: now,
        }).where(and(
          eq(deposits.id, deposit.id), eq(deposits.type, 'listener'), eq(deposits.status, 'pending'), isNull(deposits.expiresAt),
        )).returning();
        if (rejected) return NextResponse.json({
          error: error.code === 'LISTENER_ACCOUNT_REQUIRED' ? error.code : 'LISTENER_PAYMENT_CREATE_FAILED',
        }, { status: error.code === 'LISTENER_ACCOUNT_REQUIRED' ? 400 : 502, headers });
      }
      console.error('[USER_LISTENER_DEPOSIT_CREATE_UNCERTAIN]');
      deposit = (await readExisting()) ?? deposit;
    }
    const status = deposit.status === 'pending' && deposit.expiresAt === null ? 202 : reservedNow ? 201 : 200;
    return NextResponse.json({ deposit: publicListenerDeposit(deposit) }, { status, headers });
  } catch {
    console.error('[USER_LISTENER_DEPOSIT_CREATE_FAILED]');
    return NextResponse.json({ error: 'LISTENER_PAYMENT_CREATE_FAILED' }, { status: 502, headers });
  }
}
