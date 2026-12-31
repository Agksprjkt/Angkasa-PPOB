import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getAuthSettings } from '@/lib/server/system-config';
import { getTelegramConfig } from '@/lib/server/integration-settings';
import { telegramApi, TelegramDeliveryError } from '@/lib/server/telegram';
export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const body = await request.json().catch(() => null);
  const config = await getTelegramConfig();
  try {
    const webhookUrl = new URL('/api/telegram/webhook', getAuthSettings().baseUrl).href;
    if (body?.action === 'status') {
      const info = await telegramApi('getWebhookInfo', {});
      return NextResponse.json({ url: info?.url ?? '', webhookUrl, pending: info?.pending_update_count ?? 0 });
    }
    if (body?.action === 'register') {
      const url = new URL(webhookUrl);
      if (url.protocol !== 'https:' || !config.commandsEnabled || !config.webhookSecret || config.webhookSecret.length < 32) return NextResponse.json({ error: 'HTTPS_AND_SECRET_REQUIRED', webhookUrl }, { status: 400 });
      await telegramApi('setWebhook', { url: url.href, secret_token: config.webhookSecret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false });
      return NextResponse.json({ ok: true, webhookUrl });
    }
    if (body?.action === 'test-operations' || body?.action === 'test-success') {
      const chatId = body.action === 'test-success' ? config.successChatId : config.chatId;
      if (!chatId) return NextResponse.json({ error: 'DESTINATION_REQUIRED' }, { status: 400 });
      await telegramApi('sendMessage', { chat_id: chatId, text: 'Tes koneksi Telegram dari dashboard admin. Tidak ada transaksi pelanggan.' });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'INVALID_ACTION' }, { status: 400 });
  } catch (error) {
    if (error instanceof TelegramDeliveryError) {
      console.warn('[ADMIN_TELEGRAM_REQUEST_FAILED]', { status: error.status });
      return NextResponse.json(
        { error: error.status === 401 ? 'TELEGRAM_BOT_TOKEN_INVALID' : 'TELEGRAM_REQUEST_FAILED', status: error.status },
        { status: 502 },
      );
    }
    console.warn('[ADMIN_TELEGRAM_REQUEST_FAILED]', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: 'TELEGRAM_REQUEST_FAILED' }, { status: 502 });
  }
}
