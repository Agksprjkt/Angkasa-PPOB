import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { syncAdminTransaction } from '@/lib/server/orders/admin-sync';
export const runtime = 'nodejs';
export async function POST(request: NextRequest, { params }: { params: Promise<{ transactionId: string }> }) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  if (Number(request.headers.get('content-length') ?? 0) > 1024) return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  const body = await request.json().catch(() => ({}));
  return syncAdminTransaction(session.user.id, (await params).transactionId, body?.confirmProviderSync === true);
}
