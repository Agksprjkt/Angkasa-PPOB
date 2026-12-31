import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { sessions } from '@/lib/server/db/schema';

export const runtime = 'nodejs';

const SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1000;

export async function POST(request: NextRequest) {
  const sessionResult = await getAuth().api.getSession({
    headers: request.headers,
  });
  if (!sessionResult) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_IDLE_MS);
  const db = getDatabase();
  const [updated] = await db
    .update(sessions)
    .set({
      lastActivityAt: now,
      expiresAt,
      updatedAt: now,
    })
    .where(eq(sessions.token, sessionResult.session.token))
    .returning({ id: sessions.id });

  if (!updated) {
    return NextResponse.json({ error: 'SESSION_EXPIRED' }, { status: 401 });
  }

  await getAuth().api.updateSession({
    headers: request.headers,
    body: { lastActivityAt: now.getTime() },
  });

  return NextResponse.json({ activityAt: now.toISOString() });
}
