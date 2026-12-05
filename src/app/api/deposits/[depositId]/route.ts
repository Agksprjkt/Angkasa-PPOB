import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { deposits } from '@/lib/server/db/schema';
import { getListenerConfig } from '@/lib/server/integration-settings';
import { refreshListenerDeposit } from '@/lib/server/listener-deposits';
import { cancelListenerPayment, ListenerPaymentError } from '@/lib/server/listener-payment';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ depositId: string }> },
) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const { depositId } = await context.params;
  const current = await getDatabase()
    .select()
    .from(deposits)
    .where(and(eq(deposits.id, depositId), eq(deposits.userId, session.user.id)))
    .limit(1)
    .then((rows) => rows[0]);
  if (!current) return NextResponse.json({ error: 'DEPOSIT_NOT_FOUND' }, { status: 404 });

  try {
    const deposit = current.type === 'listener' && current.status === 'pending'
      ? await refreshListenerDeposit(current.id)
      : current;
    if (deposit?.type === 'listener') {
      const { publicListenerDeposit } = await import('@/lib/server/listener-deposits');
      return NextResponse.json({ deposit: publicListenerDeposit(deposit) }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    return NextResponse.json({ deposit }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error(
      '[USER_LISTENER_PAYMENT_STATUS_FAILED]',
      error instanceof Error ? error.message : 'Unknown AutoMutasi error',
    );
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'LISTENER_STATUS_UNAVAILABLE' },
      { status: 502 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ depositId: string }> },
) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const { depositId } = await context.params;
  const db = getDatabase();
  const [current] = await db.select().from(deposits).where(and(
    eq(deposits.id, depositId),
    eq(deposits.userId, session.user.id),
  )).limit(1);
  if (!current) return NextResponse.json({ error: 'DEPOSIT_NOT_FOUND' }, { status: 404 });
  if (current.status === 'rejected' && current.adminNote === 'Dibatalkan oleh pengguna.') {
    return NextResponse.json({ ok: true });
  }
  if (current.status !== 'pending' && !(current.type === 'listener' && current.status === 'cancelling')) {
    return NextResponse.json({ error: 'DEPOSIT_NOT_PENDING' }, { status: 409 });
  }

  if (current.type !== 'listener') {
    const now = new Date();
    const [cancelled] = await db.update(deposits).set({
      status: 'rejected',
      adminNote: 'Dibatalkan oleh pengguna.',
      reviewedAt: now,
      updatedAt: now,
    }).where(and(
      eq(deposits.id, current.id),
      eq(deposits.userId, session.user.id),
      eq(deposits.status, 'pending'),
    )).returning({ id: deposits.id });
    if (!cancelled) return NextResponse.json({ error: 'DEPOSIT_NOT_PENDING' }, { status: 409 });
    return NextResponse.json({ ok: true });
  }

  const providerReference = current.providerReference;
  const listenerEnvironment = current.listenerEnvironment;
  if (!providerReference || !listenerEnvironment) {
    return NextResponse.json({ error: 'LISTENER_DEPOSIT_REFERENCE_MISSING' }, { status: 409 });
  }

  let deposit = current;
  const previousNote = current.status === 'pending' ? current.adminNote : null;
  if (current.status === 'pending') {
    const [claimed] = await db.update(deposits).set({
      status: 'cancelling',
      adminNote: 'Pembatalan diproses oleh pengguna.',
      updatedAt: new Date(),
    }).where(and(
      eq(deposits.id, current.id),
      eq(deposits.userId, session.user.id),
      eq(deposits.status, 'pending'),
    )).returning();
    if (!claimed) return NextResponse.json({ error: 'DEPOSIT_NOT_PENDING' }, { status: 409 });
    deposit = claimed;
  }

  try {
    const config = await getListenerConfig(listenerEnvironment);
    await cancelListenerPayment(config, providerReference);
  } catch (error) {
    const [restored] = await db.update(deposits).set({
      status: 'pending',
      adminNote: previousNote,
      updatedAt: new Date(),
    }).where(and(
      eq(deposits.id, deposit.id),
      eq(deposits.status, 'cancelling'),
    )).returning({ id: deposits.id });
    if (!restored) {
      console.error('[USER_LISTENER_DEPOSIT_CANCEL_RESTORE_FAILED]', deposit.id);
      return NextResponse.json({ error: 'DEPOSIT_CANCEL_STATE_RECOVERY_FAILED' }, { status: 500 });
    }

    if (error instanceof ListenerPaymentError && error.code === 'LISTENER_ORDER_CONFLICT') {
      try {
        await refreshListenerDeposit(deposit.id, true);
      } catch (refreshError) {
        console.error(
          '[USER_LISTENER_DEPOSIT_CANCEL_STATUS_FAILED]',
          refreshError instanceof Error ? refreshError.message : 'Unknown AutoMutasi error',
        );
      }
      return NextResponse.json({ error: 'LISTENER_PAYMENT_ALREADY_PROCESSED' }, { status: 409 });
    }
    if (error instanceof ListenerPaymentError &&
      (error.code === 'LISTENER_CANCEL_UNSUPPORTED' || error.upstreamStatus === 404)) {
      return NextResponse.json({ error: 'LISTENER_CANCEL_UNSUPPORTED' }, { status: 502 });
    }
    console.error(
      '[USER_LISTENER_DEPOSIT_CANCEL_FAILED]',
      error instanceof Error ? error.message : 'Unknown AutoMutasi error',
    );
    return NextResponse.json({ error: 'LISTENER_CANCEL_FAILED' }, { status: 502 });
  }

  const now = new Date();
  const [cancelled] = await db.update(deposits).set({
    status: 'rejected',
    adminNote: 'Dibatalkan oleh pengguna.',
    reviewedAt: now,
    updatedAt: now,
  }).where(and(
    eq(deposits.id, deposit.id),
    eq(deposits.status, 'cancelling'),
  )).returning({ id: deposits.id });
  if (!cancelled) {
    const [latest] = await db.select().from(deposits).where(eq(deposits.id, deposit.id)).limit(1);
    if (latest?.status === 'rejected' && latest.adminNote === 'Dibatalkan oleh pengguna.') {
      return NextResponse.json({ ok: true });
    }
    console.error('[USER_LISTENER_DEPOSIT_CANCEL_FINALIZE_FAILED]', deposit.id);
    return NextResponse.json({ error: 'DEPOSIT_CANCEL_STATE_RECOVERY_FAILED' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
