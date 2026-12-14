import { asc, eq, inArray } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { isAdministrator } from '@/lib/server/authorization';
import { getDatabase } from '@/lib/server/db/client';
import { pushSubscriptions, users } from '@/lib/server/db/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!(await isAdministrator(request.headers))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  try {
    const subscribers = await getDatabase().select({
      id: pushSubscriptions.id,
      userId: users.id,
      name: users.name,
      role: users.role,
      updatedAt: pushSubscriptions.updatedAt,
    }).from(pushSubscriptions)
      .innerJoin(users, eq(users.id, pushSubscriptions.userId))
      .where(inArray(users.role, ['user', 'agent']))
      .orderBy(asc(users.name));
    return NextResponse.json({ count: subscribers.length, subscribers }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[ADMIN_PUSH_SUBSCRIBERS_GET_FAILED]', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'PUSH_SUBSCRIBERS_UNAVAILABLE' }, { status: 503 });
  }
}
