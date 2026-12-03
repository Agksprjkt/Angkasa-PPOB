// Saving a payment QR to the device. The QR lives only as a data URL in the page,
// so the buyer otherwise has to screenshot it to pay from another banking app.

export function qrImageFileName(prefix: string, reference: string) {
  const safeReference = reference
    .trim()
    // A dot is legal in a name but ".." is not worth keeping in a download.
    .replace(/\.{2,}/g, '-')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 64);
  return safeReference ? `qris-${prefix}-${safeReference}.png` : `qris-${prefix}.png`;
}

function dataUrlToBlob(dataUrl: string) {
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:image/') || comma < 0) {
    throw new Error('QRIS belum siap diunduh.');
  }
  const meta = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  const isBase64 = meta.includes(';base64');
  const bytes = isBase64
    ? Uint8Array.from(atob(payload), (char) => char.charCodeAt(0))
    : new TextEncoder().encode(decodeURIComponent(payload));
  return new Blob([bytes], { type: meta.split(';')[0] });
}

/** Downloads the QR PNG. Returns the message to show the buyer. */
export function downloadQrImage(dataUrl: string | null | undefined, fileName: string) {
  if (!dataUrl) throw new Error('QRIS belum siap diunduh.');
  const blob = dataUrlToBlob(dataUrl);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'Gambar QRIS tersimpan di perangkat.';
}

/** Native share with the image when supported, else a download. */
export async function shareQrImage(
  dataUrl: string | null | undefined,
  fileName: string,
  text: string,
) {
  if (!dataUrl) throw new Error('QRIS belum siap dibagikan.');
  const file = new File([dataUrlToBlob(dataUrl)], fileName, { type: 'image/png' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title: 'QRIS pembayaran', text, files: [file] });
    return 'Gambar QRIS berhasil dibagikan.';
  }
  downloadQrImage(dataUrl, fileName);
  return 'Perangkat belum mendukung berbagi gambar. Gambar QRIS diunduh.';
}
