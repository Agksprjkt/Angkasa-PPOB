import { NextRequest, NextResponse } from 'next/server';
import { getTelegramConfig } from '@/lib/server/integration-settings';
import { parseTelegramUpdate } from '@/lib/telegram-operations';
import { enqueueTelegramUpdate, telegramActor, telegramSecretMatches } from '@/lib/server/telegram-operations';
import { telegramApi } from '@/lib/server/telegram';
export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  const config = await getTelegramConfig();
  if (!telegramSecretMatches(request.headers.get('x-telegram-bot-api-secret-token'), config.webhookSecret)) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  if (!config.commandsEnabled) return NextResponse.json({ ok: true });
  const reader = request.body?.getReader();
  if (!reader) return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16384) { await reader.cancel(); return NextResponse.json({ error: 'TOO_LARGE' }, { status: 413 }); }
    chunks.push(value);
  }
  let input;
  try { input = parseTelegramUpdate(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
  catch { return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 }); }
  if (!input) return NextResponse.json({ ok: true });
  const actorId = await telegramActor(input);
  if (!actorId) return NextResponse.json({ ok: true });
  await enqueueTelegramUpdate(input, actorId);
  if (input.callbackId) await telegramApi('answerCallbackQuery', { callback_query_id: input.callbackId, text: 'Permintaan diterima.' }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
