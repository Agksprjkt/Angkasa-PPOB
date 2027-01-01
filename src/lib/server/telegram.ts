import 'server-only';

import { lookup } from 'node:dns';
import { request } from 'node:https';
import { getTelegramConfig } from '@/lib/server/integration-settings';

export async function fetchTelegram(url: string, init: RequestInit) {
  const target = new URL(url);
  const headers = new Headers(init.headers);
  let body: Buffer | undefined;
  if (init.body instanceof FormData) {
    const encoded = new Response(init.body);
    headers.set('Content-Type', encoded.headers.get('content-type')!);
    body = Buffer.from(await encoded.arrayBuffer());
  } else if (typeof init.body === 'string') {
    body = Buffer.from(init.body);
  }
  const result = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({
      hostname: target.hostname,
      port: 443,
      path: `${target.pathname}${target.search}`,
      method: init.method,
      headers: Object.fromEntries(headers),
      lookup: (hostname, options, callback) =>
        lookup(hostname, { ...options, family: 4 }, callback),
      timeout: 55_000,
    }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => resolve({
        status: response.statusCode ?? 502,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
      response.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Telegram request timed out')));
    req.on('error', reject);
    req.end(body);
  });
  return new Response(result.body, { status: result.status });
}

export async function sendTelegramMessage(message: string) {
  const config = await getTelegramConfig();
  if (!config.botToken || !config.chatId) return false;

  const response = await fetchTelegram(
    `https://api.telegram.org/bot${encodeURIComponent(config.botToken)}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: config.chatId,
        text: message,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) {
    throw new Error(`Telegram Bot API returned HTTP ${response.status}`);
  }
  const result: unknown = await response.json();
  if (
    typeof result !== 'object' ||
    result === null ||
    !('ok' in result) ||
    result.ok !== true
  ) {
    throw new Error('Telegram Bot API rejected the message');
  }
  return true;
}

export class TelegramDeliveryError extends Error {
  constructor(public readonly status: number, public readonly retryAfter: number = 0) { super('TELEGRAM_DELIVERY_FAILED'); }
}
export async function telegramApi(method: 'sendMessage' | 'answerCallbackQuery' | 'getWebhookInfo' | 'setWebhook' | 'getChat', body: Record<string, unknown>) {
  const config = await getTelegramConfig();
  if (!config.botToken) throw new TelegramDeliveryError(400);
  const response = await fetchTelegram('https://api.telegram.org/bot' + encodeURIComponent(config.botToken) + '/' + method, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json() as { ok?: boolean; result?: { id?: number; title?: string; type?: string; is_forum?: boolean; message_id?: number; url?: string; pending_update_count?: number }; parameters?: { retry_after?: number } };
  if (!response.ok || !result.ok) throw new TelegramDeliveryError(response.status, Math.min(86400, Math.max(0, result.parameters?.retry_after ?? 0)));
  return result.result;
}
