import 'server-only';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { and, eq, isNull, lte, or, sql, gt, lt } from 'drizzle-orm';
import { getDatabase } from './db/client';
import { telegramActions, telegramJobs, transactions, users, products, invoices } from './db/schema';
import { getTelegramConfig } from './integration-settings';
import { parseTelegramMappings, type TelegramInput, maskTelegramDestination, formatTelegramSuccess } from '@/lib/telegram-operations';
import { telegramApi, TelegramDeliveryError } from './telegram';
import { retryAdminTransaction } from './orders/admin-retry';
import { syncAdminTransaction } from './orders/admin-sync';
import { runDigiflazzPostpaidProductSync, runDigiflazzProductSync } from './digiflazz-product-sync';
import { getStoreSettings } from './store-settings';

export function telegramSecretMatches(provided: string | null, expected: string | undefined) {
  if (!provided || !expected || expected.length < 32) return false;
  const a = Buffer.from(provided), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function telegramActor(input: Pick<TelegramInput, 'senderId'>) {
  const config = await getTelegramConfig();
  if (!config.commandsEnabled) return null;
  const id = parseTelegramMappings(config.adminMappings)[input.senderId];
  if (!id) return null;
  const [actor] = await getDatabase().select({ id: users.id, role: users.role }).from(users).where(eq(users.id, id)).limit(1);
  return actor?.role === 'admin' ? actor.id : null;
}

export async function enqueueTelegramUpdate(input: TelegramInput, actorId: string) {
  const db = getDatabase();
  // A durable per-admin bucket limits accepted jobs even when Redis is unavailable.
  const bucket = `rate:${actorId}:${Math.floor(Date.now() / 60000)}`;
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: telegramJobs.id }).from(telegramJobs).where(eq(telegramJobs.id, `update:${input.updateId}`)).limit(1);
    if (existing) return true;
    const [rate] = await tx.insert(telegramJobs).values({ id: bucket, kind: 'rate', payload: '{}', status: 'done', attempts: 1, availableAt: new Date() }).onConflictDoUpdate({ target: telegramJobs.id, set: { attempts: sql`${telegramJobs.attempts} + 1` } }).returning({ attempts: telegramJobs.attempts });
    if (rate.attempts > 20) return false;
    await tx.insert(telegramJobs).values({ id: `update:${input.updateId}`, kind: 'update', payload: JSON.stringify({ ...input, actorId }), availableAt: new Date() }).onConflictDoNothing();
    return true;
  });
}

type Button = { text: string; callback_data: string };
async function action(input: TelegramInput, actorId: string, name: string, payload: object = {}, label = name): Promise<Button> {
  const id = randomUUID();
  await getDatabase().insert(telegramActions).values({ id, actorId, chatId: input.chatId, action: name, payload: JSON.stringify(payload), expiresAt: new Date(Date.now() + 5 * 60000) });
  return { text: label, callback_data: id };
}
async function reply(input: TelegramInput, text: string, buttons: Button[] = []) {
  await getDatabase().insert(telegramJobs).values({ id: `reply:${input.updateId}`, kind: 'message', payload: JSON.stringify({ chat_id: input.chatId, text: text.slice(0, 3800), ...(buttons.length ? { reply_markup: { inline_keyboard: buttons.map((b) => [b]) } } : {}) }), availableAt: new Date() }).onConflictDoNothing();
}

async function showOrder(input: TelegramInput, actorId: string, code: string) {
  const db = getDatabase();
  const [invoice] = await db.select().from(invoices).where(eq(invoices.invoiceNumber, code)).limit(1);
  const [order] = await db.select().from(transactions).where(invoice ? eq(transactions.invoiceId, invoice.id) : eq(transactions.referenceId, code)).limit(1);
  if (!order && invoice) {
    return reply(input, `Pesanan: ${invoice.invoiceNumber}\nStatus pembayaran: ${invoice.paymentStatus}\nStatus pesanan: ${invoice.transactionStatus}\nTujuan: ${maskTelegramDestination(invoice.destination)}\nTotal: Rp ${(invoice.payableAmount ?? invoice.totalPay).toLocaleString('id-ID')}`);
  }
  if (!order) return reply(input, 'Pesanan tidak ditemukan.');
  const buttons: Button[] = [];
  if (order.status === 'pending' || order.status === 'success') {
    buttons.push(await action(input, actorId, 'refresh', { transactionId: order.id }, 'Perbarui status vendor'));
  }
  const [product] = await db.select().from(products).where(eq(products.id, order.productId)).limit(1);
  if (order.status === 'failed' && order.paymentMethod === 'balance' && order.userId && !order.billInquiryId && !order.needsManualReview && product?.vendor === 'Digiflazz' && product.status === 'active') {
    buttons.push(await action(input, actorId, 'retry-prompt', { transactionId: order.id }, 'Hit ulang (potong saldo lagi)'));
  }
  const status = order.status === 'success' ? 'Berhasil' : order.status === 'failed' ? 'Gagal' : 'Diproses';
  return reply(input, `Pesanan: ${order.referenceId}\n${order.productName}\nStatus: ${status}\nTujuan: ${maskTelegramDestination(order.destination)}\nTotal: Rp ${order.amount.toLocaleString('id-ID')}`, buttons);
}

async function processUpdate(input: TelegramInput & { actorId: string }) {
  const actorId = await telegramActor(input);
  if (!actorId || actorId !== input.actorId) return;
  const db = getDatabase();
  if (input.actionId) {
    const [selected] = await db.update(telegramActions).set({ consumedAt: new Date() }).where(and(eq(telegramActions.id, input.actionId), eq(telegramActions.actorId, actorId), eq(telegramActions.chatId, input.chatId), isNull(telegramActions.consumedAt), gt(telegramActions.expiresAt, new Date()))).returning();
    if (!selected) return reply(input, 'Tombol kedaluwarsa atau sudah digunakan. Buka /pesanan lagi.');
    const payload = JSON.parse(selected.payload) as { transactionId?: string; referenceId?: string; amount?: number; updatedAt?: string };
    if (selected.action === 'lookup') {
      await db.insert(telegramActions).values({ id: `lookup:${actorId}:${input.chatId}`, actorId, chatId: input.chatId, action: 'await-code', payload: '{}', expiresAt: new Date(Date.now() + 5 * 60000) }).onConflictDoUpdate({ target: telegramActions.id, set: { consumedAt: null, expiresAt: new Date(Date.now() + 5 * 60000) } });
      return reply(input, 'Kirim kode pesanan dalam 5 menit.');
    }
    if (selected.action === 'sync' || selected.action === 'sync-prepaid' || selected.action === 'sync-postpaid') {
      try {
        const postpaid = selected.action === 'sync-postpaid';
        const outcome = postpaid
          ? await runDigiflazzPostpaidProductSync()
          : await runDigiflazzProductSync('manual');
        if ('skipped' in outcome) return reply(input, `Sync produk tidak dijalankan: ${outcome.skipped}.`);
        const { total, synced, created, updated, skipped } = outcome.result;
        return reply(input, `Sinkronisasi ${postpaid ? 'pascabayar' : 'prepaid'} selesai.\nTotal: ${total}\nDiproses: ${synced}\nBaru: ${created}\nDiperbarui: ${updated}\nDilewati: ${skipped}`);
      } catch (error) {
        console.error('[TELEGRAM_MANUAL_PRODUCT_SYNC_FAILED]', error instanceof Error ? error.message : 'Unknown sync error');
        return reply(input, 'Sinkronisasi produk gagal. Periksa pengaturan vendor dan coba lagi dari chat ini atau dashboard.');
      }
    }
    if (!payload.transactionId) return;
    if (selected.action === 'refresh') {
      const response = await syncAdminTransaction(actorId, payload.transactionId, true);
      const result = await response.json();
      return reply(input, result.error ? `Status: ${result.error}` : `Status terbaru: ${result.transaction?.status ?? 'tidak berubah'}`);
    }
    if (selected.action === 'retry-prompt') {
      const [order] = await db.select().from(transactions).where(eq(transactions.id, payload.transactionId)).limit(1);
      if (!order || order.status !== 'failed' || order.paymentMethod !== 'balance' || order.needsManualReview) return reply(input, 'Pesanan tidak dapat diulang.');
      return reply(input, `KONFIRMASI HIT ULANG\n${order.referenceId}\n${order.productName}\nTujuan: ${maskTelegramDestination(order.destination)}\nSaldo pelanggan DIPOTONG KEMBALI Rp ${order.amount.toLocaleString('id-ID')}. Hanya lanjutkan setelah refund terverifikasi. Berlaku 5 menit.`, [await action(input, actorId, 'retry', { transactionId: order.id, referenceId: order.referenceId, amount: order.amount, updatedAt: order.updatedAt.toISOString() }, 'Ya, potong saldo dan hit ulang')]);
    }
    if (selected.action === 'retry' && payload.referenceId && payload.amount && payload.updatedAt) {
      const response = await retryAdminTransaction(actorId, payload.transactionId, { referenceId: payload.referenceId, amount: payload.amount, updatedAt: payload.updatedAt }, 'telegram');
      const result = await response.json();
      return reply(input, `Hit ulang: ${result.error ?? result.transaction?.status ?? 'periksa status pesanan'}`);
    }
    return;
  }
  if (input.text === '/sync') {
    return reply(input, 'Pilih daftar produk Digiflazz yang akan disinkronkan:', [
      await action(input, actorId, 'sync-prepaid', {}, 'Sinkronkan prepaid'),
      await action(input, actorId, 'sync-postpaid', {}, 'Sinkronkan pascabayar'),
    ]);
  }
  if (input.text.startsWith('/pesanan ')) return showOrder(input, actorId, input.text.slice(9).trim().toUpperCase());
  if (!input.text.startsWith('/')) {
    const [context] = await db.update(telegramActions).set({ consumedAt: new Date() }).where(and(eq(telegramActions.id, `lookup:${actorId}:${input.chatId}`), isNull(telegramActions.consumedAt), gt(telegramActions.expiresAt, new Date()))).returning();
    if (context) return showOrder(input, actorId, input.text.toUpperCase());
  }
  return reply(input, '/pesanan <kode> - cek pesanan\n/sync - sinkronisasi produk dengan konfirmasi\nPerintah hanya tersedia untuk admin terdaftar di chat pribadi.', [await action(input, actorId, 'lookup', {}, 'Cek pesanan')]);
}

export async function processTelegramJobs(limit = 15) {
  const db = getDatabase();
  const now = new Date();
  const recentRetention = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const rateRetention = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  await db.delete(telegramActions).where(lte(telegramActions.expiresAt, now));
  await db.delete(telegramJobs).where(and(eq(telegramJobs.kind, 'rate'), lt(telegramJobs.createdAt, rateRetention)));
  await db.delete(telegramJobs).where(and(
    or(eq(telegramJobs.kind, 'update'), eq(telegramJobs.kind, 'message')),
    lt(telegramJobs.createdAt, recentRetention),
    or(eq(telegramJobs.status, 'done'), eq(telegramJobs.status, 'failed')),
  ));
  let processed = 0;
  for (let index = 0; index < limit; index++) {
    const now = new Date();
    const due = and(or(eq(telegramJobs.status, 'pending'), and(eq(telegramJobs.status, 'running'), lte(telegramJobs.leaseUntil, now))), lte(telegramJobs.availableAt, now));
    const [candidate] = await db.select().from(telegramJobs).where(due).orderBy(telegramJobs.availableAt).limit(1);
    if (!candidate) break;
    const token = randomUUID();
    const [job] = await db.update(telegramJobs).set({ status: 'running', leaseToken: token, leaseUntil: new Date(Date.now() + 10 * 60000), attempts: sql`${telegramJobs.attempts} + 1` }).where(and(eq(telegramJobs.id, candidate.id), due)).returning();
    if (!job) continue;
    const owned = and(eq(telegramJobs.id, job.id), eq(telegramJobs.leaseToken, token));
    try {
      let messageId: number | undefined;
      if (job.kind === 'update') await processUpdate(JSON.parse(job.payload));
      else if (job.kind === 'message') {
        const payload = JSON.parse(job.payload);
        const actor = await telegramActor({ senderId: String(payload.chat_id) });
        if (actor) messageId = (await telegramApi('sendMessage', { ...payload, disable_web_page_preview: true }))?.message_id;
      } else if (job.kind === 'success') {
        const payload = JSON.parse(job.payload) as { transactionId: string; referenceId: string; channelId: string };
        const config = await getTelegramConfig();
        const [order] = await db.select().from(transactions).where(and(eq(transactions.id, payload.transactionId), eq(transactions.referenceId, payload.referenceId), eq(transactions.status, 'success'))).limit(1);
        if (order && config.successEnabled && config.successChatId === payload.channelId) {
          const store = await getStoreSettings();
          messageId = (await telegramApi('sendMessage', {
            chat_id: payload.channelId,
            ...(config.successMessageThreadId ? { message_thread_id: Number(config.successMessageThreadId) } : {}),
            text: formatTelegramSuccess(order, store.storeName),
            disable_web_page_preview: true,
          }))?.message_id;
        }
      }
      await db.update(telegramJobs).set({ status: 'done', messageId: messageId ? String(messageId) : null, leaseUntil: null, lastError: null }).where(owned);
    } catch (error) {
      const permanent = error instanceof TelegramDeliveryError && error.status >= 400 && error.status < 500 && error.status !== 429;
      const failed = permanent || job.attempts >= 5;
      const seconds = error instanceof TelegramDeliveryError && error.retryAfter ? error.retryAfter : Math.min(3600, 30 * 2 ** job.attempts);
      await db.update(telegramJobs).set({ status: failed ? 'failed' : 'pending', leaseUntil: null, availableAt: new Date(Date.now() + seconds * 1000), lastError: error instanceof TelegramDeliveryError ? `TELEGRAM_HTTP_${error.status}` : 'JOB_FAILED' }).where(owned);
    }
    processed++;
  }
  return { processed };
}
