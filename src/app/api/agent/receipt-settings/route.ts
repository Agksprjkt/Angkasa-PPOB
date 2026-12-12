import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { users } from '@/lib/server/db/schema';

export const runtime = 'nodejs';

async function getAgent(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) {
    return { response: NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 }) };
  }
  if (session.user.role !== 'agent') {
    return { response: NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 }) };
  }
  return { userId: session.user.id };
}

export async function GET(request: NextRequest) {
  const access = await getAgent(request);
  if (access.response) return access.response;

  try {
    const [user] = await getDatabase()
      .select({
        name: users.name,
        receiptStoreName: users.receiptStoreName,
        receiptLogoFile: users.receiptLogoFile,
      })
      .from(users)
      .where(eq(users.id, access.userId));

    if (!user) return NextResponse.json({ error: 'USER_NOT_FOUND' }, { status: 404 });
    return NextResponse.json(
      {
        storeName: user.receiptStoreName ?? user.name,
        logoUrl: user.receiptLogoFile ? '/api/agent/receipt-settings/logo' : null,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error(
      '[AGENT_RECEIPT_SETTINGS_GET_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return NextResponse.json({ error: 'RECEIPT_SETTINGS_UNAVAILABLE' }, { status: 503 });
  }
}

export async function PUT(request: NextRequest) {
  const access = await getAgent(request);
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }

  const storeName = body && typeof body === 'object' && 'storeName' in body
    ? body.storeName
    : undefined;
  if (
    typeof storeName !== 'string' ||
    storeName.trim().length < 2 ||
    storeName.trim().length > 60
  ) {
    return NextResponse.json({ error: 'INVALID_STORE_NAME' }, { status: 400 });
  }

  try {
    await getDatabase()
      .update(users)
      .set({ receiptStoreName: storeName.trim(), updatedAt: new Date() })
      .where(eq(users.id, access.userId));
    return NextResponse.json(
      { storeName: storeName.trim() },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    console.error(
      '[AGENT_RECEIPT_SETTINGS_SAVE_FAILED]',
      error instanceof Error ? error.message : 'Unknown database error',
    );
    return NextResponse.json({ error: 'RECEIPT_SETTINGS_SAVE_FAILED' }, { status: 503 });
  }
}
