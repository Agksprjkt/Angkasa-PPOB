import { generateVAPIDKeys } from 'web-push';
import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getIntegrationConfig, saveIntegrationSettings } from '@/lib/server/integration-settings';
import { getWebPushConfig } from '@/lib/server/web-push';
import { isValidVapidKeyPair, isValidVapidSubject } from '@/lib/vapid-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const allowedKeys = ['publicKey', 'privateKey', 'subject'] as const;
const attempts = new Map<string, { count: number; resetAt: number }>();

async function requireAdmin(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  return session?.user.role === 'admin' ? session.user.id : null;
}

function overLimit(adminId: string) {
  const now = Date.now();
  const state = attempts.get(adminId);
  if (!state || state.resetAt <= now) {
    attempts.set(adminId, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  state.count += 1;
  return state.count > 5;
}

export async function GET(request: NextRequest) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  let resolved;
  try {
    resolved = await getWebPushConfig();
  } catch (error) {
    console.error('[ADMIN_WEB_PUSH_CONFIG_READ_FAILED]', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'WEB_PUSH_SETTINGS_UNAVAILABLE' }, { status: 503 });
  }
  return NextResponse.json({
    configured: resolved.enabled,
    publicKey: resolved.publicKey,
    subject: resolved.subject || 'mailto:admin@angkasapay.store',
    sources: resolved.sources,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  const adminId = await requireAdmin(request);
  if (!adminId) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  if (overLimit(adminId)) {
    return NextResponse.json({ error: 'TOO_MANY_REQUESTS' }, { status: 429 });
  }
  if (Number(request.headers.get('content-length') ?? 0) > 8192) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }
  const body = payload as Record<string, unknown>;
  if (Object.keys(body).length !== 1 || body.action !== 'generate') {
    return NextResponse.json({ error: 'INVALID_ACTION' }, { status: 400 });
  }
  const keys = generateVAPIDKeys();
  return NextResponse.json({
    publicKey: keys.publicKey,
    privateKey: keys.privateKey,
    subject: 'mailto:admin@angkasapay.store',
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: NextRequest) {
  const adminId = await requireAdmin(request);
  if (!adminId) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  if (Number(request.headers.get('content-length') ?? 0) > 8192) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }
  const body = payload as Record<string, unknown>;
  if (Object.keys(body).some((key) => !allowedKeys.includes(key as (typeof allowedKeys)[number]))) {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }

  const publicKey = typeof body.publicKey === 'string' ? body.publicKey.trim() : '';
  const privateKey = typeof body.privateKey === 'string' ? body.privateKey.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(publicKey)) {
    return NextResponse.json({ error: 'INVALID_VAPID_KEYS' }, { status: 400 });
  }
  if (!isValidVapidSubject(subject)) {
    return NextResponse.json({ error: 'INVALID_VAPID_SUBJECT' }, { status: 400 });
  }
  let existingConfig;
  try {
    existingConfig = await getWebPushConfig();
  } catch (error) {
    console.error('[ADMIN_WEB_PUSH_CONFIG_READ_FAILED]', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'WEB_PUSH_SETTINGS_UNAVAILABLE' }, { status: 503 });
  }
  if (!privateKey && existingConfig.sources.privateKey === 'environment') {
    return NextResponse.json({ error: 'VAPID_ENVIRONMENT_LOCKED' }, { status: 409 });
  }

  let values;
  try {
    ({ values } = await getIntegrationConfig());
  } catch (error) {
    console.error('[ADMIN_WEB_PUSH_SETTINGS_READ_FAILED]', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'WEB_PUSH_SETTINGS_UNAVAILABLE' }, { status: 503 });
  }
  const resolvedPrivateKey = privateKey || values.vapidPrivateKey?.trim() || '';
  if (!isValidVapidKeyPair(publicKey, resolvedPrivateKey)) {
    return NextResponse.json({ error: 'INVALID_VAPID_KEYS' }, { status: 400 });
  }
  try {
    await saveIntegrationSettings(adminId, {
      vapidPublicKey: publicKey,
      ...(privateKey ? { vapidPrivateKey: privateKey } : {}),
      vapidSubject: subject,
    }, []);
    return NextResponse.json({ configured: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[ADMIN_WEB_PUSH_SETTINGS_SAVE_FAILED]', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'WEB_PUSH_SETTINGS_SAVE_FAILED' }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest) {
  const adminId = await requireAdmin(request);
  if (!adminId) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  try {
    await saveIntegrationSettings(adminId, {}, ['vapidPublicKey', 'vapidPrivateKey', 'vapidSubject']);
    return NextResponse.json({ configured: false }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[ADMIN_WEB_PUSH_SETTINGS_CLEAR_FAILED]', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'WEB_PUSH_SETTINGS_CLEAR_FAILED' }, { status: 503 });
  }
}
