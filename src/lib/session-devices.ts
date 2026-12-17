export const MAX_ACTIVE_DEVICES = 3;

export type SessionDeviceRow = {
  id: string;
  deviceId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
};

export type ActiveDevice = {
  id: string;
  deviceId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
  sessionCount: number;
  isCurrent: boolean;
  sessionIds: string[];
};

export function sessionDeviceKey(session: Pick<SessionDeviceRow, 'id' | 'deviceId'>) {
  return session.deviceId ? `device:${session.deviceId}` : `session:${session.id}`;
}

export function groupActiveSessions(
  sessions: SessionDeviceRow[],
  currentSessionId: string,
): ActiveDevice[] {
  const devices = new Map<string, ActiveDevice>();

  for (const session of sessions) {
    const id = sessionDeviceKey(session);
    const existing = devices.get(id);
    if (!existing) {
      devices.set(id, {
        id,
        deviceId: session.deviceId,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        sessionCount: 1,
        isCurrent: session.id === currentSessionId,
        sessionIds: [session.id],
      });
      continue;
    }

    existing.sessionCount += 1;
    existing.isCurrent ||= session.id === currentSessionId;
    existing.sessionIds.push(session.id);
    if (session.createdAt > existing.createdAt) {
      existing.createdAt = session.createdAt;
      existing.ipAddress = session.ipAddress;
      existing.userAgent = session.userAgent;
    }
    if (session.expiresAt > existing.expiresAt) {
      existing.expiresAt = session.expiresAt;
    }
  }

  return [...devices.values()].sort((left, right) =>
    right.createdAt.getTime() - left.createdAt.getTime(),
  );
}

export function isDeviceLimitExceeded(deviceCount: number) {
  return deviceCount > MAX_ACTIVE_DEVICES;
}

export function isDeviceLimitedRole(role: string | null | undefined) {
  return role === 'user' || role === 'agent';
}
