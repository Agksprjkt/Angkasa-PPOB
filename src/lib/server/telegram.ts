import 'server-only';

import { getTelegramConfig } from '@/lib/server/integration-settings';

export async function sendTelegramMessage(message: string) {
  const config = await getTelegramConfig();
  if (!config.botToken || !config.chatId) return false;

  const response = await fetch(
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
