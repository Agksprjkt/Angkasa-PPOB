export function parseTelegramMappings(value: string): Record<string, string> {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('INVALID_ADMIN_MAPPING');
  const entries = Object.entries(parsed);
  if (entries.length > 50 || entries.some(([id, user]) => !/^[1-9]\d{0,15}$/.test(id) || typeof user !== 'string' || !user.trim() || user.length > 128)) throw new Error('INVALID_ADMIN_MAPPING');
  return Object.fromEntries(entries);
}

export type TelegramInput = { updateId: number; senderId: string; chatId: string; text: string; callbackId?: string; actionId?: string };
export function parseTelegramUpdate(value: unknown): TelegramInput | null {
  if (!value || typeof value !== 'object') return null;
  const update = value as Record<string, unknown>;
  if (!Number.isSafeInteger(update.update_id) || Number(update.update_id) < 0) return null;
  const callback = update.callback_query as Record<string, unknown> | undefined;
  const message = (callback ? callback.message : update.message) as Record<string, unknown> | undefined;
  const sender = (callback ? callback.from : message?.from) as Record<string, unknown> | undefined;
  const chat = message?.chat as Record<string, unknown> | undefined;
  if (chat?.type !== 'private' || !Number.isSafeInteger(chat.id) || !Number.isSafeInteger(sender?.id) || sender?.is_bot || chat.id !== sender?.id) return null;
  if (callback && (typeof callback.id !== 'string' || typeof callback.data !== 'string' || !/^[a-f0-9-]{36}$/.test(callback.data))) return null;
  return { updateId: Number(update.update_id), senderId: String(sender!.id), chatId: String(chat.id), text: typeof message?.text === 'string' ? message.text.slice(0, 256).trim() : '', ...(callback ? { callbackId: String(callback.id), actionId: String(callback.data) } : {}) };
}

export function maskTelegramDestination(value: string) {
  const digits = value.replace(/\D/g, '');
  return /^\+?[\d -]+$/.test(value) && digits.length >= 8 ? `${digits.slice(0, 3)}****${digits.slice(-2)}` : '[disamarkan]';
}
export function formatTelegramSuccess(order: { referenceId: string; productName: string; destination: string; amount: number; updatedAt: Date }, storeName: string) {
  const safe = (text: string) => text.replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 160);
  return `SUKSES\n${safe(storeName)}\nPesanan: ${safe(order.referenceId)}\nProduk: ${safe(order.productName)}\nTujuan: ${maskTelegramDestination(order.destination)}\nTotal: Rp ${order.amount.toLocaleString('id-ID')}\nSN: [disamarkan]\nWaktu: ${order.updatedAt.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`;
}
