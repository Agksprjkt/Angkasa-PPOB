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
    if (body?.action === 'discover-destination') {
      const input = typeof body.chatId === 'string' ? body.chatId.trim() : '';
      const link = /^(?:https?:\/\/)?(?:www\.)?t\.me\/(c\/[1-9]\d{4,19}|[a-z][a-z0-9_]{4,31})(?:\/([1-9]\d{0,9})(?:\/([1-9]\d{0,9}))?)?\/?(?:\?[^#]*)?$/i.exec(input);
      const target = link?.[1];
      const chatId = target
        ? (target.toLowerCase().startsWith('c/') ? '-100' + target.slice(2) : '@' + target)
        : input;
      if (!/^(?:-?\d{5,30}|@[a-z][a-z0-9_]{4,31})$/i.test(chatId)) {
        return NextResponse.json({ error: 'INVALID_TELEGRAM_CHAT_ID' }, { status: 400 });
      }
      if (!config.botToken) return NextResponse.json({ error: 'TELEGRAM_TOKEN_REQUIRED' }, { status: 400 });
      const chat = await telegramApi('getChat', { chat_id: chatId });
      if (!chat?.id || !chat.type || !['group', 'supergroup', 'channel'].includes(chat.type)) {
        return NextResponse.json({ error: 'TELEGRAM_GROUP_REQUIRED' }, { status: 400 });
      }

      // A single trailing number is a message ID, not proof of a forum topic.
      const threadIds = new Set<number>();
      if (chat.is_forum && link?.[3]) {
        threadIds.add(Number(link[2]));
      } else if (chat.is_forum) {
        // Topic discovery is optional. Never interrupt an active webhook to poll for messages.
        try {
          const info = await telegramApi('getWebhookInfo', {});
          if (info?.url === '') {
            const response = await fetch('https://api.telegram.org/bot' + encodeURIComponent(config.botToken) + '/getUpdates', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ limit: 100 }), signal: AbortSignal.timeout(10000),
            });
            if (response.ok) {
              type Update = { message?: { chat: { id: number }; message_id: number; message_thread_id?: number; forum_topic_created?: object } };
              const updates = await response.json() as { result?: Update[] };
              for (const { message } of updates.result ?? []) {
                if (message?.chat.id !== chat.id || (link?.[2] && message.message_id !== Number(link[2]))) continue;
                const id = message.message_thread_id ?? (message.forum_topic_created ? message.message_id : undefined);
                if (id && Number.isSafeInteger(id) && id > 0) threadIds.add(id);
              }
            }
          }
        } catch {
          // getChat already verified the destination; the admin can enter a topic manually.
        }
      }
      return NextResponse.json({ chats: [{
        id: String(chat.id), title: chat.title ?? String(chat.id), type: chat.type,
        threadIds: [...threadIds].sort((a, b) => a - b),
      }] });
    }
    if (body?.action === 'status') {
      const info = await telegramApi('getWebhookInfo', {}) as { url?: string; pending_update_count?: number } | undefined;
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
      await telegramApi('sendMessage', {
        chat_id: chatId,
        ...(body.action === 'test-success' && config.successMessageThreadId ? { message_thread_id: Number(config.successMessageThreadId) } : {}),
        text: 'Tes koneksi Telegram dari dashboard admin. Tidak ada transaksi pelanggan.',
      });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'INVALID_ACTION' }, { status: 400 });
  } catch (error) {
    if (error instanceof TelegramDeliveryError) {
      if (body?.action === 'discover-destination' && [400, 403].includes(error.status)) {
        return NextResponse.json({ error: 'TELEGRAM_CHAT_NOT_FOUND' }, { status: 400 });
      }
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
