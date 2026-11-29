import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { consumeRateLimit } from '@/lib/server/rate-limit';
import { listActiveSessions, revokeSessionById } from '@/lib/server/sessions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

function clientKey(request: NextRequest) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return (forwarded || request.headers.get('x-real-ip') || 'unknown').slice(0, 128);
}

export async function GET(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session || session.user.role !== 'admin') {
    return json({ error: 'FORBIDDEN' }, 403);
  }

  const userId = request.nextUrl.searchParams.get('userId');
  if (!userId) return json({ error: 'USER_ID_REQUIRED' }, 400);

  try {
    const rows = await listActiveSessions(userId);
    return json({
      sessions: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error(
      '[ADMIN_SESSIONS_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return json({ error: 'SESSIONS_UNAVAILABLE' }, 503);
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session || session.user.role !== 'admin') {
    return json({ error: 'FORBIDDEN' }, 403);
  }

  if (!(await consumeRateLimit(`admin-sessions:${clientKey(request)}`, 60, 10 * 60_000))) {
    return json({ error: 'RATE_LIMITED' }, 429);
  }

  const id = request.nextUrl.searchParams.get('id');
  if (!id) return json({ error: 'SESSION_ID_REQUIRED' }, 400);
  if (id === session.session.id) {
    return json({ error: 'CANNOT_REVOKE_CURRENT_SESSION' }, 409);
  }

  try {
    const removed = await revokeSessionById(id);
    if (!removed) return json({ error: 'SESSION_NOT_FOUND' }, 404);
    return json({ revoked: 1 });
  } catch (error) {
    console.error(
      '[ADMIN_SESSIONS_DELETE_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return json({ error: 'SESSION_REVOKE_FAILED' }, 503);
  }
}
