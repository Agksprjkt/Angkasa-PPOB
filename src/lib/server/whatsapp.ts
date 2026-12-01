import 'server-only';
import { createOpenWaTextRequest } from './openwa-request';
import { getWhatsAppConfig } from './integration-settings';
import { getStoreSettings } from './store-settings';

type WhatsAppProvider = 'fonnte' | 'openwa';
type JsonRecord = Record<string, unknown>;

function requiredValue(name: string, value: string | undefined): string {
  const resolved = value?.trim();
  if (!resolved) {
    throw new Error(`Configure ${name} in the server environment or admin dashboard`);
  }
  return resolved;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function assertProviderAccepted(response: Response, provider: string) {
  if (!response.ok) {
    throw new Error(
      `${provider} WhatsApp provider returned HTTP ${response.status}`,
    );
  }

  const result: unknown = await response.json();
  if (isRecord(result) && result.status === false) {
    throw new Error(`${provider} WhatsApp provider rejected the OTP message`);
  }
  if (isRecord(result) && result.success === false) {
    throw new Error(`${provider} WhatsApp provider rejected the OTP message`);
  }
}

export async function sendWhatsAppMessage(phoneNumber: string, message: string) {
  const config = await getWhatsAppConfig();
  const provider = config.provider as WhatsAppProvider | undefined;
  const signal = AbortSignal.timeout(10_000);

  if (provider === 'fonnte') {
    const body = new FormData();
    body.set('target', phoneNumber.replace(/^\+/, ''));
    body.set('countryCode', '0');
    body.set('message', message);

    const response = await fetch('https://api.fonnte.com/send', {
      method: 'POST',
      headers: {
        Authorization: requiredValue('FONNTE_TOKEN', config.fonnteToken),
      },
      body,
      signal,
    });

    await assertProviderAccepted(response, 'Fonnte');
    return;
  }

  if (provider === 'openwa') {
    const request = createOpenWaTextRequest(phoneNumber, message, {
      apiUrl: config.openwaApiUrl,
      apiKey: config.openwaApiKey,
      sessionId: config.openwaSessionId,
    });
    const response = await fetch(request.url, {
      ...request.init,
      signal,
    });

    await assertProviderAccepted(response, 'OpenWA');
    return;
  }

  throw new Error(
    'Set WHATSAPP_PROVIDER to either "fonnte" or "openwa" before sending WhatsApp messages',
  );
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