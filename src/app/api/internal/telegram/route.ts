import { NextRequest, NextResponse } from 'next/server';
import { isInternalJobAuthorized } from '@/lib/server/internal-job-auth';
import { getTelegramConfig } from '@/lib/server/integration-settings';
import { fetchTelegram } from '@/lib/server/telegram';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  if (!isInternalJobAuthorized(request)) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const config = await getTelegramConfig();
  return NextResponse.json({ configured: Boolean(config.botToken && config.chatId) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  if (!isInternalJobAuthorized(request)) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (!Number.isSafeInteger(contentLength) || contentLength > 50 * 1024 * 1024) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413 });
  }
  const form = await request.formData();
  const kind = form.get('kind');
  const config = await getTelegramConfig();
  if (!config.botToken || !config.chatId) {
    return NextResponse.json({ error: 'TELEGRAM_NOT_CONFIGURED' }, { status: 503 });
  }

  const endpoint = kind === 'document' ? 'sendDocument' : kind === 'message' ? 'sendMessage' : kind === 'delete' ? 'deleteMessage' : null;
  if (!endpoint) return NextResponse.json({ error: 'INVALID_KIND' }, { status: 400 });

  if (kind === 'delete') {
    const messageId = form.get('messageId');
    if (typeof messageId !== 'string' || !/^\d+$/.test(messageId)) {
      return NextResponse.json({ error: 'INVALID_MESSAGE_ID' }, { status: 400 });
    }
    try {
      const response = await fetchTelegram(`https://api.telegram.org/bot${encodeURIComponent(config.botToken)}/deleteMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ chat_id: config.chatId, message_id: messageId }).toString(),
        signal: AbortSignal.timeout(10_000),
      });
      const result: unknown = await response.json();
      if (!response.ok || typeof result !== 'object' || result === null || !('ok' in result) || result.ok !== true) {
        return NextResponse.json({ error: 'TELEGRAM_DELETE_FAILED' }, { status: 502 });
      }
      return NextResponse.json({ deleted: true }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
      return NextResponse.json({ error: 'TELEGRAM_DELETE_FAILED' }, { status: 502 });
    }
  }

  const body = new FormData();
  body.set('chat_id', config.chatId);
  if (kind === 'message') {
    const text = form.get('text');
    if (typeof text !== 'string' || text.length > 4096) {
      return NextResponse.json({ error: 'INVALID_MESSAGE' }, { status: 400 });
    }
    body.set('text', text);
    body.set('parse_mode', 'HTML');
    body.set('disable_web_page_preview', 'true');
  } else {
    const file = form.get('document');
    if (!(file instanceof File) || file.size > 49 * 1024 * 1024) {
      return NextResponse.json({ error: 'INVALID_DOCUMENT' }, { status: 400 });
    }
    body.set('document', file);
    const caption = form.get('caption');
    if (typeof caption === 'string') body.set('caption', caption.slice(0, 1024));
  }

  if (kind === 'message') {
    try {
      const response = await fetchTelegram(`https://api.telegram.org/bot${encodeURIComponent(config.botToken)}/sendMessage`, {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(10_000),
      });
      const result: unknown = await response.json();
      if (!response.ok || typeof result !== 'object' || result === null || !('ok' in result) || result.ok !== true) {
        return NextResponse.json({ error: 'TELEGRAM_SEND_FAILED' }, { status: 502 });
      }
      const messageId = 'result' in result && typeof result.result === 'object' && result.result !== null && 'message_id' in result.result
        ? result.result.message_id
        : null;
      return NextResponse.json({ messageId }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
      return NextResponse.json({ error: 'TELEGRAM_SEND_FAILED' }, { status: 502 });
    }
  }

  try {
    const response = await fetchTelegram(`https://api.telegram.org/bot${encodeURIComponent(config.botToken)}/${endpoint}`, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(55_000),
    });
    const result: unknown = await response.json();
    if (!response.ok || typeof result !== 'object' || result === null || !('ok' in result) || result.ok !== true) {
      return NextResponse.json({ error: 'TELEGRAM_SEND_FAILED' }, { status: 502 });
    }
    const messageId = 'result' in result && typeof result.result === 'object' && result.result !== null && 'message_id' in result.result
      ? result.result.message_id
      : null;
    return NextResponse.json({ messageId }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'TELEGRAM_SEND_FAILED' }, { status: 502 });
  }
}
