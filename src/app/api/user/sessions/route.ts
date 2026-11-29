import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { consumeRateLimit } from '@/lib/server/rate-limit';
import { listActiveSessions, revokeOtherSessions, revokeSessionById } from '@/lib/server/sessions';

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
  if (!session) return json({ error: 'UNAUTHORIZED' }, 401);

  try {
    const rows = await listActiveSessions(session.user.id);
    return json({
      currentSessionId: session.session.id,
      sessions: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error(
      '[USER_SESSIONS_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return json({ error: 'SESSIONS_UNAVAILABLE' }, 503);
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return json({ error: 'UNAUTHORIZED' }, 401);

  if (!(await consumeRateLimit(`user-sessions:${clientKey(request)}`, 20, 10 * 60_000))) {
    return json({ error: 'RATE_LIMITED' }, 429);
  }

  const id = request.nextUrl.searchParams.get('id');
  const revokeOthers = request.nextUrl.searchParams.get('others') === '1';
  if (!revokeOthers && !id) return json({ error: 'SESSION_ID_REQUIRED' }, 400);
  if (id === session.session.id) {
    return json({ error: 'CANNOT_REVOKE_CURRENT_SESSION' }, 409);
  }

  try {
    if (revokeOthers) {
      const removed = await revokeOtherSessions(session.user.id, session.session.id);
      return json({ revoked: removed });
    }
    const removed = await revokeSessionById(id as string, session.user.id);
    if (!removed) return json({ error: 'SESSION_NOT_FOUND' }, 404);
    return json({ revoked: 1 });
  } catch (error) {
    console.error(
      '[USER_SESSIONS_DELETE_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return json({ error: 'SESSION_REVOKE_FAILED' }, 503);
  }
}
