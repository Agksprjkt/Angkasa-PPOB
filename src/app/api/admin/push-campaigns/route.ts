import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { isAdministrator } from '@/lib/server/authorization';
import { getDatabase } from '@/lib/server/db/client';
import { pushCampaigns } from '@/lib/server/db/schema';
import { processDuePushCampaigns } from '@/lib/server/push-campaigns';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const frequencies = ['once', 'daily', 'weekly', 'monthly'] as const;
function record(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function safeUrl(value: string) { if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return true; try { return new URL(value).protocol === 'https:'; } catch { return false; } }
function parse(value: unknown) {
  if (!record(value) || Object.keys(value).some(key => !['title', 'body', 'url', 'frequency', 'nextRunAt'].includes(key))) return null;
  const { title, body, url, frequency, nextRunAt } = value;
  const date = typeof nextRunAt === 'string' ? new Date(nextRunAt) : new Date(NaN);
  if (typeof title !== 'string' || !title.trim() || title.length > 120 || typeof body !== 'string' || !body.trim() || body.length > 500 || typeof url !== 'string' || url.length > 500 || !safeUrl(url) || !frequencies.includes(frequency as typeof frequencies[number]) || Number.isNaN(date.getTime()) || date <= new Date()) return null;
  return { title: title.trim(), body: body.trim(), url, frequency: frequency as typeof frequencies[number], nextRunAt: date };
}
async function requireAdmin(request: NextRequest) { return isAdministrator(request.headers); }
export async function GET(request: NextRequest) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  try { const campaigns = await getDatabase().select().from(pushCampaigns).orderBy(asc(pushCampaigns.createdAt)); return NextResponse.json({ campaigns }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return NextResponse.json({ error: 'CAMPAIGNS_UNAVAILABLE' }, { status: 503 }); }
}
export async function POST(request: NextRequest) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const id = request.nextUrl.searchParams.get('id');
  if (id) {
    try {
      const [campaign] = await getDatabase().select().from(pushCampaigns).where(eq(pushCampaigns.id, id)).limit(1);
      if (!campaign) return NextResponse.json({ error: 'CAMPAIGN_NOT_FOUND' }, { status: 404 });
      const result = await processDuePushCampaigns(id);
      if (!result || 'skipped' in result) return NextResponse.json({ error: 'CAMPAIGN_NOT_FOUND' }, { status: 404 });
      return NextResponse.json(result);
    } catch (error) {
      console.error('[ADMIN_PUSH_CAMPAIGN_SEND_FAILED]', error instanceof Error ? error.name : 'unknown');
      return NextResponse.json({ error: 'CAMPAIGN_SEND_FAILED' }, { status: 503 });
    }
  }
  let payload: unknown; try { payload = await request.json(); } catch { return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 }); }
  const campaign = parse(payload); if (!campaign) return NextResponse.json({ error: 'INVALID_CAMPAIGN' }, { status: 400 });
  try { const [created] = await getDatabase().insert(pushCampaigns).values({ ...campaign, id: randomUUID() }).returning(); return NextResponse.json({ campaign: created }, { status: 201 }); }
  catch { return NextResponse.json({ error: 'CAMPAIGN_COULD_NOT_BE_CREATED' }, { status: 503 }); }
}
export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  try {
    return NextResponse.json(await processDuePushCampaigns());
  } catch (error) { console.error('[ADMIN_PUSH_CAMPAIGN_SCHEDULE_FAILED]', error instanceof Error ? error.name : 'unknown'); return NextResponse.json({ error: 'CAMPAIGN_SCHEDULE_FAILED' }, { status: 503 }); }
}
export async function DELETE(request: NextRequest) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const id = request.nextUrl.searchParams.get('id'); if (!id) return NextResponse.json({ error: 'CAMPAIGN_ID_REQUIRED' }, { status: 400 });
  try { await getDatabase().delete(pushCampaigns).where(eq(pushCampaigns.id, id)); return NextResponse.json({ success: true }); }
  catch { return NextResponse.json({ error: 'CAMPAIGN_COULD_NOT_BE_DELETED' }, { status: 503 }); }
}
