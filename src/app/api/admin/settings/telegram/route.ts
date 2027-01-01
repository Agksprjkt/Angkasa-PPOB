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
      if (typeof body.chatId !== 'string') return NextResponse.json({ error: 'INVALID_TELEGRAM_CHAT_ID' }, { status: 400 });
      const suppliedId = body.chatId.trim();
      const linkMatch = /^https?:\/\/(?:www\.)?t\.me\/c\/(\d{5,30})\/(\d+)(?:\?.*)?$/.exec(suppliedId);
      const chatId = linkMatch ? `-100${linkMatch[1]}` : suppliedId;
      if (!/^-?\d{5,30}$/.test(chatId)) return NextResponse.json({ error: 'INVALID_TELEGRAM_CHAT_ID' }, { status: 400 });
      const updatesResponse = await fetch(`https://api.telegram.org/bot${encodeURIComponent(config.botToken ?? '')}/getUpdates`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limit: 100 }), signal: AbortSignal.timeout(10000) });
      const updatesBody = await updatesResponse.json() as { ok?: boolean; result?: unknown };
      if (!updatesResponse.ok || !updatesBody.ok || !Array.isArray(updatesBody.result)) throw new TelegramDeliveryError(updatesResponse.status);
      const updates = updatesBody.result as Array<Record<string, unknown>>;
      type TelegramChat = { id: number | string; type: string; title?: string };
      type TelegramMessage = { chat?: TelegramChat; message_thread_id?: number; message_id?: number; forum_topic_created?: object; forum_topic_edited?: object };
      type TelegramUpdate = { message?: TelegramMessage; channel_post?: TelegramMessage; my_chat_member?: { chat?: TelegramChat } };
      const chats = new Map<string, { id: string; title: string; type: string; threadIds: number[] }>();
      const addThreadId = (threadIds: number[], threadId: unknown) => {
        if (typeof threadId === 'number' && Number.isInteger(threadId) && !threadIds.includes(threadId)) threadIds.push(threadId);
      };
      for (const rawUpdate of updates ?? []) {
        const update = rawUpdate as TelegramUpdate;
        const message = update.message ?? update.channel_post;
        const chat = message?.chat ?? update.my_chat_member?.chat ?? update.channel_post?.chat;
        if (chat && String(chat.id) === chatId && ['group', 'supergroup', 'channel'].includes(chat.type)) {
          const existing = chats.get(String(chat.id)) ?? { id: String(chat.id), title: chat.title ?? String(chat.id), type: chat.type, threadIds: [] };
          addThreadId(existing.threadIds, message?.message_thread_id);
          chats.set(String(chat.id), existing);
        }
        const topicMessage = update.message;
        const topic = topicMessage?.forum_topic_created ?? topicMessage?.forum_topic_edited;
        const topicChat = topicMessage?.chat;
        if (topic && topicMessage && topicChat && String(topicChat.id) === chatId && topicChat.type === 'supergroup') {
          const existing = chats.get(String(topicChat.id)) ?? { id: String(topicChat.id), title: topicChat.title ?? String(topicChat.id), type: topicChat.type, threadIds: [] };
          const threadId = topicMessage.message_thread_id ?? topicMessage.message_id;
          addThreadId(existing.threadIds, threadId);
          chats.set(String(topicChat.id), existing);
        }
      }
      const found = chats.get(chatId);
      if (!found && linkMatch) {
        const threadId = Number(linkMatch[2]);
        chats.set(chatId, { id: chatId, title: chatId, type: 'supergroup', threadIds: [threadId] });
      }
      return NextResponse.json({ chats: [...chats.values()].map((chat) => ({ ...chat, threadIds: chat.threadIds.sort((a, b) => a - b) })) });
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
