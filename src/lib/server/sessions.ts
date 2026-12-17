import 'server-only';

import { and, desc, eq, gt, ne } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { sessions } from '@/lib/server/db/schema';
import {
  groupActiveSessions,
  type ActiveDevice,
  type SessionDeviceRow,
} from '@/lib/session-devices';

export type ActiveSession = SessionDeviceRow;

// Reads the session table directly instead of Better Auth's /list-sessions,
// which refuses to answer once the session is older than freshAge (24h) — the
// user who most needs to review their devices is exactly that one.
export async function listActiveSessions(userId: string): Promise<ActiveSession[]> {
  return getDatabase()
    .select({
      id: sessions.id,
      deviceId: sessions.deviceId,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.createdAt));
}

export async function listActiveDevices(
  userId: string,
  currentSessionId: string,
): Promise<ActiveDevice[]> {
  return groupActiveSessions(await listActiveSessions(userId), currentSessionId);
}

export async function revokeDeviceSessions(
  userId: string,
  deviceKey: string,
  currentSessionId: string,
) {
  const device = (await listActiveDevices(userId, currentSessionId))
    .find((item) => item.id === deviceKey);
  if (!device) return { status: 'not_found' as const, revoked: 0 };
  if (device.isCurrent) return { status: 'current' as const, revoked: 0 };

  const condition = device.deviceId
    ? and(eq(sessions.userId, userId), eq(sessions.deviceId, device.deviceId))
    : and(eq(sessions.userId, userId), eq(sessions.id, device.sessionIds[0]));
  const removed = await getDatabase()
    .delete(sessions)
    .where(condition)
    .returning({ id: sessions.id });
  return { status: 'revoked' as const, revoked: removed.length };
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
