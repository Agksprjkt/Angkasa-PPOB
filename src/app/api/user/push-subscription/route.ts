import { NextRequest, NextResponse } from 'next/server';
import type { PushSubscription } from 'web-push';
import { getAuth } from '@/lib/server/auth';
import { getDatabase } from '@/lib/server/db/client';
import { pushSubscriptions } from '@/lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { getVapidPublicKey, removePushSubscription, savePushSubscription } from '@/lib/server/web-push';

export const runtime = 'nodejs';

async function getMember(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session || !['user', 'agent'].includes(session.user.role ?? 'user')) return null;
  return session.user.id;
}

export async function GET(request: NextRequest) {
  const userId = await getMember(request);
  if (!userId) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const publicKey = getVapidPublicKey();
  const subscriptions = await getDatabase().select({ id: pushSubscriptions.id })
    .from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)).limit(1);
  return NextResponse.json({ enabled: Boolean(publicKey && process.env.VAPID_PRIVATE_KEY?.trim()), subscribed: subscriptions.length > 0, publicKey });
}

export async function POST(request: NextRequest) {
  const userId = await getMember(request);
  if (!userId) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  if (!getVapidPublicKey() || !process.env.VAPID_PRIVATE_KEY) return NextResponse.json({ error: 'PUSH_UNAVAILABLE' }, { status: 503 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 }); }
  const subscription = (body as { subscription?: unknown } | null)?.subscription;
  if (!subscription || typeof subscription !== 'object' || Array.isArray(subscription)) return NextResponse.json({ error: 'INVALID_SUBSCRIPTION' }, { status: 400 });
  const value = subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  let endpointUrl: URL;
  try {
    if (typeof value.endpoint !== 'string' || value.endpoint.length > 2048) throw new Error();
    endpointUrl = new URL(value.endpoint);
    if (endpointUrl.protocol !== 'https:' || !endpointUrl.hostname || endpointUrl.username || endpointUrl.password || endpointUrl.hash) throw new Error();
  } catch {
    return NextResponse.json({ error: 'INVALID_SUBSCRIPTION' }, { status: 400 });
  }
  if (typeof value.keys?.p256dh !== 'string' || !/^[A-Za-z0-9_-]{40,128}$/.test(value.keys.p256dh) || typeof value.keys?.auth !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(value.keys.auth)) return NextResponse.json({ error: 'INVALID_SUBSCRIPTION' }, { status: 400 });
  await savePushSubscription(userId, subscription as PushSubscription);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const userId = await getMember(request);
  if (!userId) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 }); }
  const endpoint = (body as { endpoint?: unknown } | null)?.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return NextResponse.json({ error: 'INVALID_SUBSCRIPTION' }, { status: 400 });
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.hash) throw new Error();
  } catch {
    return NextResponse.json({ error: 'INVALID_SUBSCRIPTION' }, { status: 400 });
  }
  await removePushSubscription(userId, endpoint);
  return NextResponse.json({ ok: true });
}
