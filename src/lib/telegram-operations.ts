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

export function maskTelegramSerial(value: string) {
  const serial = value.replace(/[\r\n\u0000-\u001f]/g, '').trim();
  if (!serial) return '[tidak tersedia]';
  if (serial.length <= 6) return '*'.repeat(serial.length);
  const prefixLength = Math.min(4, Math.ceil(serial.length / 4));
  const suffixLength = Math.min(3, Math.ceil(serial.length / 5));
  return `${serial.slice(0, prefixLength)}${'*'.repeat(Math.max(3, serial.length - prefixLength - suffixLength))}${serial.slice(-suffixLength)}`;
}

const telegramPaymentMethodLabels: Record<string, string> = {
  balance: 'Saldo',
  midtrans: 'Midtrans',
  xendit: 'Xendit',
  doku: 'Doku',
  listener: 'AutoMutasi',
  manual_bank: 'Transfer Bank',
  static_qris: 'QRIS Statis',
};

export function formatTelegramSuccess(order: {
  referenceId: string;
  productName: string;
  destination: string;
  amount: number;
  paymentMethod: string;
  sn?: string | null;
  updatedAt: Date;
}, storeName: string) {
  const safe = (text: string) => text.replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 160);
  const serial = order.sn?.trim() ? maskTelegramSerial(order.sn) : '[tidak tersedia]';
  const paymentMethod = telegramPaymentMethodLabels[order.paymentMethod] ?? order.paymentMethod.replaceAll('_', ' ');
  return [
    '✅ TRANSAKSI BERHASIL',
    `🏪 ${safe(storeName)}`,
    '━━━━━━━━━━━━',
    `🧾 Pesanan: ${safe(order.referenceId)}`,
    `📦 Produk: ${safe(order.productName)}`,
    `💳 Metode bayar: ${safe(paymentMethod)}`,
    `🎯 Tujuan: ${maskTelegramDestination(order.destination)}`,
    `💰 Total: Rp ${order.amount.toLocaleString('id-ID')}`,
    `🔐 SN: ${serial}`,
    `🕐 ${order.updatedAt.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`,
  ].join('\n');
}
