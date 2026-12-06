import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { listWebhookLogs, pruneWebhookLogs } from '@/lib/server/webhook-logs';
import { toJsonLines, webhookLogFileName } from '@/lib/webhook-log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RETENTION_DAYS = 30;
const MAX_DAYS = 30;
// Only the listener webhook writes rows today; listing a provider that never
// logs would just hand the admin an empty file.
const PROVIDERS = new Set(['listener']);

async function requireAdmin(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  return session?.user.role === 'admin';
}

export async function GET(request: NextRequest) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  const provider = request.nextUrl.searchParams.get('provider') ?? 'listener';
  if (!PROVIDERS.has(provider)) {
    return NextResponse.json({ error: 'INVALID_PROVIDER' }, { status: 400 });
  }
  const requested = Number(request.nextUrl.searchParams.get('days') ?? 7);
  const days = Number.isInteger(requested) && requested >= 1 && requested <= MAX_DAYS ? requested : 7;

  try {
    // Retention rides along with the download so no cron or extra worker is
    // needed; the admin is the only reader of this table.
    await pruneWebhookLogs(RETENTION_DAYS);
    const rows = await listWebhookLogs(provider, days);
    return new NextResponse(toJsonLines(rows), {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Content-Disposition': `attachment; filename="${webhookLogFileName(new Date())}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error(
      '[ADMIN_WEBHOOK_LOG_EXPORT_FAILED]',
      error instanceof Error ? error.message : 'Unknown error',
    );
    return NextResponse.json({ error: 'WEBHOOK_LOG_FAILED' }, { status: 503 });
  }
}
