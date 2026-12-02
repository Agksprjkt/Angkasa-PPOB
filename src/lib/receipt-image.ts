import type { Transaction } from '@/types/ppob';
import { DEFAULT_STORE_NAME } from '@/lib/store-branding';

// Canvas receipt rendering shared by the payment result dialog and the receipt
// modal, so both produce the exact same image.

export type StoreIdentity = {
  storeName: string;
  supportPhone: string;
  logoUrl: string | null;
};

export const defaultStoreIdentity: StoreIdentity = {
  storeName: DEFAULT_STORE_NAME,
  supportPhone: '',
  logoUrl: null,
};

export function wrapCanvasText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const pieces = context.measureText(word).width > maxWidth
      ? word.match(new RegExp(`.{1,${Math.max(1, Math.floor(maxWidth / 14))}}`, 'g')) ?? [word]
      : [word];
    for (const piece of pieces) {
      const candidate = line ? `${line} ${piece}` : piece;
      if (line && context.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = piece;
      } else {
        line = candidate;
      }
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function loadReceiptLogo(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export async function createReceiptImage(
  transaction: Transaction,
  store: StoreIdentity,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const width = 720;
  const padding = 52;
  const contentWidth = width - padding * 2;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Browser tidak dapat membuat gambar struk.');

  const rows = [
    ['Waktu Transaksi', new Date(transaction.createdAt).toLocaleString('id-ID')],
    ['No. Referensi', transaction.referenceId],
    ['Kategori', `${transaction.operator} • ${transaction.category}`],
    ['Produk', transaction.productName],
    ['No. Tujuan', transaction.destination],
    ...(transaction.serverZoneId ? [['Server ID', transaction.serverZoneId]] : []),
    ...(transaction.customerName ? [['Nama Pelanggan', transaction.customerName]] : []),
  ].map(([label, value]) => {
    context.font = '22px Arial, sans-serif';
    return {
      label,
      value,
      lines: wrapCanvasText(context, value, contentWidth),
    };
  });
  context.font = '21px Arial, sans-serif';
  const serialLines = transaction.sn
    ? wrapCanvasText(context, transaction.sn, contentWidth - 36)
    : [];
  const rowsHeight = rows.reduce((height, row) => height + 58 + row.lines.length * 29, 0);
  const serialHeight = transaction.sn ? 82 + serialLines.length * 28 : 0;
  const height = 340 + rowsHeight + serialHeight + 180;
  canvas.width = width;
  canvas.height = height;

  context.fillStyle = '#f1f5f9';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#ffffff';
  context.fillRect(20, 20, width - 40, height - 40);

  let y = 52;
  const logo = await loadReceiptLogo(store.logoUrl);
  if (logo) {
    const maxWidth = 250;
    const maxHeight = 86;
    const scale = Math.min(maxWidth / logo.naturalWidth, maxHeight / logo.naturalHeight, 1);
    const logoWidth = logo.naturalWidth * scale;
    const logoHeight = logo.naturalHeight * scale;
    context.drawImage(logo, (width - logoWidth) / 2, y, logoWidth, logoHeight);
    y += maxHeight + 12;
  } else {
    context.fillStyle = '#0f172a';
    context.font = 'bold 30px Arial, sans-serif';
    context.textAlign = 'center';
    const nameLines = wrapCanvasText(context, store.storeName || DEFAULT_STORE_NAME, contentWidth);
    for (const line of nameLines.slice(0, 2)) {
      context.fillText(line, width / 2, y + 32);
      y += 36;
    }
    y += 8;
  }

  context.fillStyle = '#64748b';
  context.font = '18px Arial, sans-serif';
  context.textAlign = 'center';
  context.fillText(
    transaction.status === 'success' ? 'Bukti Pembayaran Transaksi' : 'Detail Transaksi',
    width / 2,
    y + 4,
  );
  y += 28;

  const statusLabel = transaction.status === 'success'
    ? 'LUNAS / BERHASIL'
    : transaction.status === 'pending'
      ? 'SEDANG DIPROSES'
      : 'GAGAL';
  const statusColor = transaction.status === 'success'
    ? '#047857'
    : transaction.status === 'pending'
      ? '#b45309'
      : '#be123c';
  context.font = 'bold 16px Arial, sans-serif';
  const statusWidth = context.measureText(statusLabel).width + 36;
  context.fillStyle = transaction.status === 'success'
    ? '#d1fae5'
    : transaction.status === 'pending'
      ? '#fef3c7'
      : '#ffe4e6';
  context.fillRect((width - statusWidth) / 2, y, statusWidth, 32);
  context.fillStyle = statusColor;
  context.fillText(statusLabel, width / 2, y + 22);
  y += 56;

  const drawSeparator = () => {
    context.setLineDash([6, 6]);
    context.strokeStyle = '#cbd5e1';
    context.beginPath();
    context.moveTo(padding, y);
    context.lineTo(width - padding, y);
    context.stroke();
    context.setLineDash([]);
    y += 24;
  };
  drawSeparator();

  for (const row of rows) {
    context.textAlign = 'left';
    context.fillStyle = '#64748b';
    context.font = '16px Arial, sans-serif';
    context.fillText(row.label, padding, y + 16);
    y += 28;
    context.fillStyle = '#0f172a';
    context.font = '22px Arial, sans-serif';
    for (const line of row.lines) {
      context.fillText(line, padding, y + 20);
      y += 29;
    }
    y += 20;
  }

  if (transaction.sn) {
    drawSeparator();
    context.textAlign = 'center';
    context.fillStyle = '#64748b';
    context.font = 'bold 15px Arial, sans-serif';
    context.fillText(
      transaction.category === 'pln' ? '20 DIGIT TOKEN LISTRIK' : 'SERIAL NUMBER (SN)',
      width / 2,
      y + 15,
    );
    y += 30;
    context.fillStyle = '#0f172a';
    context.fillRect(padding, y, contentWidth, serialLines.length * 28 + 24);
    context.fillStyle = '#ffffff';
    context.font = 'bold 21px monospace';
    for (const line of serialLines) {
      context.fillText(line, width / 2, y + 31);
      y += 28;
    }
    y += 22;
  }

  drawSeparator();
  context.textAlign = 'left';
  context.fillStyle = '#334155';
  context.font = 'bold 20px Arial, sans-serif';
  context.fillText('Total Pembayaran', padding, y + 25);
  context.textAlign = 'right';
  context.fillStyle = '#0f172a';
  context.font = 'bold 28px Arial, sans-serif';
  context.fillText(`Rp ${transaction.amount.toLocaleString('id-ID')}`, width - padding, y + 27);
  y += 72;
  if (store.supportPhone) {
    context.textAlign = 'center';
    context.fillStyle = '#64748b';
    context.font = '16px Arial, sans-serif';
    context.fillText(`Bantuan: ${store.supportPhone}`, width / 2, y);
    y += 26;
  }
  context.textAlign = 'center';
  context.fillStyle = '#94a3b8';
  context.font = '14px Arial, sans-serif';
  context.fillText('Simpan struk ini sebagai bukti transaksi.', width / 2, y + 4);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Gambar struk tidak dapat dibuat.'));
    }, 'image/png');
  });
}

function receiptFileName(transaction: Transaction) {
  return `struk-${transaction.referenceId}.png`;
}

function receiptText(transaction: Transaction, store: StoreIdentity) {
  return `BUKTI TRANSAKSI ${store.storeName}\nRef: ${transaction.referenceId}\nProduk: ${transaction.productName}\nTujuan: ${transaction.destination}\nTotal: Rp ${transaction.amount.toLocaleString('id-ID')}\nStatus: ${transaction.status.toUpperCase()}\nSN/Token: ${transaction.sn || '-'}`;
}

/** Downloads the PNG. Returns the message to show the buyer. */
export async function downloadReceiptImage(
  transaction: Transaction,
  store: StoreIdentity,
) {
  const blob = await createReceiptImage(transaction, store);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = receiptFileName(transaction);
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'Gambar struk tersimpan di perangkat.';
}

/** Native share with the image when supported, else download plus share text. */
export async function shareReceiptImage(
  transaction: Transaction,
  store: StoreIdentity,
) {
  const textToShare = receiptText(transaction, store);
  const blob = await createReceiptImage(transaction, store);
  const file = new File([blob], receiptFileName(transaction), { type: 'image/png' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title: 'Struk Transaksi', text: textToShare, files: [file] });
    return 'Gambar struk berhasil dibagikan.';
  }

  await downloadReceiptImage(transaction, store);
  if (navigator.share) {
    await navigator.share({ title: 'Struk Transaksi', text: textToShare });
    return 'Perangkat belum mendukung berbagi gambar. Gambar struk diunduh dan teks transaksi dibagikan.';
  }
  try {
    await navigator.clipboard.writeText(textToShare);
    return 'Perangkat belum mendukung berbagi gambar. Gambar struk diunduh dan teks transaksi disalin.';
  } catch {
    return 'Gambar struk diunduh. Silakan bagikan file tersebut dari perangkat Anda.';
  }
}
