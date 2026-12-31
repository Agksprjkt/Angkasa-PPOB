import { NextRequest, NextResponse } from 'next/server';
import { isInternalJobAuthorized } from '@/lib/server/internal-job-auth';
import { processTelegramJobs } from '@/lib/server/telegram-operations';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  if (!process.env.PAYMENT_RECONCILER_SECRET || Buffer.byteLength(process.env.PAYMENT_RECONCILER_SECRET) < 32) return NextResponse.json({ error: 'NOT_CONFIGURED' }, { status: 503 });
  if (!isInternalJobAuthorized(request)) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  return NextResponse.json(await processTelegramJobs());
}
