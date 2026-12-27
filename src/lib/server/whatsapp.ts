import 'server-only';
import { createWhatsAppDeliveryStore } from './whatsapp-failover';
import { deliverWhatsApp } from './whatsapp-delivery';
import { getWhatsAppConfig } from './integration-settings';
import { getStoreSettings } from './store-settings';

export async function sendWhatsAppMessage(phoneNumber: string, message: string) {
  const config = await getWhatsAppConfig();
  await deliverWhatsApp(config, phoneNumber, message, createWhatsAppDeliveryStore(config));
}

export async function sendWhatsAppOtp(phoneNumber: string, code: string) {
  const storeSettings = await getStoreSettings();
  const message = `Kode verifikasi ${storeSettings.storeName}: ${code}. Berlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`;
  await sendWhatsAppMessage(phoneNumber, message);
}

export async function sendWhatsAppRecoveryOtp(
  purpose: 'password' | 'pin',
  phoneNumber: string,
  code: string,
) {
  const storeSettings = await getStoreSettings();
  const label = purpose === 'password' ? 'kata sandi' : 'PIN transaksi';
  const message = `Kode reset ${label} ${storeSettings.storeName}: ${code}. Berlaku 5 menit. Abaikan pesan ini bila Anda tidak memintanya.`;
  await sendWhatsAppMessage(phoneNumber, message);
}

/**
 * Sent when an order is closed without the provider ever answering. The money
 * has already been returned by the caller, so this is informational only: a
 * provider outage must never turn a completed refund into a failed request.
 */
/**
 * Sent when a guest order reaches a final success, because a guest has no
 * dashboard history to open. Best effort: the caller must never fail the order
 * when WhatsApp is down.
 */
export async function sendWhatsAppTransactionSuccess(
  phoneNumber: string,
  input: {
    referenceId: string;
    productName: string;
    destination: string;
    amount: number;
    sn: string | null;
  },
) {
  const storeSettings = await getStoreSettings();
  const lines = [
    `${storeSettings.storeName}: transaksi ${input.referenceId} berhasil.`,
    `Produk: ${input.productName}`,
    `Nomor tujuan: ${input.destination}`,
    `Total: Rp ${input.amount.toLocaleString('id-ID')}`,
  ];
  if (input.sn?.trim()) {
    lines.push(`SN/Token: ${input.sn.trim()}`);
    lines.push('Simpan SN/Token ini; penjual tidak dapat menampilkannya kembali.');
  }
  lines.push('Cek status kapan saja di halaman Cek Pesanan dengan kode pesanan di atas.');
  await sendWhatsAppMessage(phoneNumber, lines.join('\n'));
}

export async function sendWhatsAppTransactionFailed(
  phoneNumber: string,
  input: {
    referenceId: string;
    productName: string;
    destination: string;
    amount: number;
    refundedToBalance: boolean;
  },
) {
  const storeSettings = await getStoreSettings();
  const amount = `Rp ${input.amount.toLocaleString('id-ID')}`;
  const refundLine = input.refundedToBalance
    ? `Dana ${amount} sudah kami kembalikan ke saldo akun Anda.`
    : `Dana ${amount} akan dikembalikan oleh admin. Balas pesan ini bila belum diterima.`;
  const message = [
    `${storeSettings.storeName}: transaksi ${input.referenceId} gagal diproses.`,
    `Produk: ${input.productName}`,
    `Nomor tujuan: ${input.destination}`,
    `Penyedia layanan tidak memberi jawaban pasti, jadi pesanan kami hentikan agar dana tidak tertahan.`,
    refundLine,
  ].join('\n');
  await sendWhatsAppMessage(phoneNumber, message);
}