import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { consumeRateLimit } from '@/lib/server/rate-limit';
import {
  listActiveDevices,
  revokeDeviceSessions,
} from '@/lib/server/sessions';
import {
  isDeviceLimitExceeded,
  isDeviceLimitedRole,
  MAX_ACTIVE_DEVICES,
} from '@/lib/session-devices';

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

async function getWebAccountSession(request: NextRequest) {
  if (/^Bearer\s/i.test(request.headers.get('authorization') ?? '')) {
    return { error: json({ error: 'WEB_SESSION_REQUIRED' }, 403) };
  }

  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return { error: json({ error: 'UNAUTHORIZED' }, 401) };
  if (!isDeviceLimitedRole(session.user.role)) {
    return { error: json({ error: 'FORBIDDEN' }, 403) };
  }
  return { session };
}

export async function GET(request: NextRequest) {
  const result = await getWebAccountSession(request);
  if (result.error) return result.error;

  try {
    const devices = await listActiveDevices(
      result.session.user.id,
      result.session.session.id,
    );
    return json({
      limit: MAX_ACTIVE_DEVICES,
      deviceCount: devices.length,
      limitExceeded: isDeviceLimitExceeded(devices.length),
      currentDeviceId: devices.find((device) => device.isCurrent)?.id ?? null,
      devices: devices.map((device) => ({
        id: device.id,
        ipAddress: device.ipAddress,
        userAgent: device.userAgent,
        createdAt: device.createdAt.toISOString(),
        expiresAt: device.expiresAt.toISOString(),
        sessionCount: device.sessionCount,
        isCurrent: device.isCurrent,
      })),
    });
  } catch (error) {
    console.error(
      '[USER_DEVICES_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return json({ error: 'DEVICES_UNAVAILABLE' }, 503);
  }
}

export async function DELETE(request: NextRequest) {
  const result = await getWebAccountSession(request);
  if (result.error) return result.error;

  if (!(await consumeRateLimit(`user-devices:${clientKey(request)}`, 20, 10 * 60_000))) {
    return json({ error: 'RATE_LIMITED' }, 429);
  }

  const id = request.nextUrl.searchParams.get('id')?.trim() ?? '';
  if (!id || id.length > 200) return json({ error: 'DEVICE_ID_REQUIRED' }, 400);

  try {
    const removal = await revokeDeviceSessions(
      result.session.user.id,
      id,
      result.session.session.id,
    );
    if (removal.status === 'current') {
      return json({ error: 'CANNOT_REVOKE_CURRENT_DEVICE' }, 409);
    }
    if (removal.status === 'not_found') {
      return json({ error: 'DEVICE_NOT_FOUND' }, 404);
    }

    const devices = await listActiveDevices(
      result.session.user.id,
      result.session.session.id,
    );
    return json({
      revoked: removal.revoked,
      deviceCount: devices.length,
      limitExceeded: isDeviceLimitExceeded(devices.length),
    });
  } catch (error) {
    console.error(
      '[USER_DEVICES_DELETE_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return json({ error: 'DEVICE_REVOKE_FAILED' }, 503);
  }
}
