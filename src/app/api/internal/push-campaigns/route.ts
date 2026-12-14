import { NextRequest, NextResponse } from 'next/server';
import { isInternalJobAuthorized } from '@/lib/server/internal-job-auth';
import { acquireRedisLease } from '@/lib/server/redis';
import { processDuePushCampaigns } from '@/lib/server/push-campaigns';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!process.env.PAYMENT_RECONCILER_SECRET || Buffer.byteLength(process.env.PAYMENT_RECONCILER_SECRET) < 32) {
    return NextResponse.json({ error: 'PUSH_CAMPAIGN_SCHEDULER_NOT_CONFIGURED' }, { status: 503 });
  }
  if (!isInternalJobAuthorized(request)) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const lease = await acquireRedisLease('ppob:lock:push-campaign-scheduler', 5 * 60_000);
  if (lease && !lease.acquired) return NextResponse.json({ skipped: 'SCHEDULER_ALREADY_RUNNING' }, { status: 202 });
  try {
    return NextResponse.json(await processDuePushCampaigns());
  } catch (error) {
    console.error('[PUSH_CAMPAIGN_SCHEDULER_FAILED]', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'PUSH_CAMPAIGN_SCHEDULE_FAILED' }, { status: 503 });
  } finally {
    if (lease?.acquired && lease.release) await lease.release();
  }
}
