import 'server-only';

import { and, desc, eq, gt, ne } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { sessions } from '@/lib/server/db/schema';

export type ActiveSession = {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
};

// Reads the session table directly instead of Better Auth's /list-sessions,
// which refuses to answer once the session is older than freshAge (24h) — the
// user who most needs to review their devices is exactly that one.
export async function listActiveSessions(userId: string): Promise<ActiveSession[]> {
  return getDatabase()
    .select({
      id: sessions.id,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.createdAt));
}

// userId is optional: omitted means an administrator acting on another account.
export async function revokeSessionById(sessionId: string, userId?: string) {
  const [removed] = await getDatabase()
    .delete(sessions)
    .where(
      userId
        ? and(eq(sessions.id, sessionId), eq(sessions.userId, userId))
        : eq(sessions.id, sessionId),
    )
    .returning({ id: sessions.id });
  return removed ?? null;
}

export async function revokeOtherSessions(userId: string, keepSessionId: string) {
  const removed = await getDatabase()
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId)))
    .returning({ id: sessions.id });
  return removed.length;
}
