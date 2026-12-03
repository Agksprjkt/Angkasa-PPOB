// Provider responses are written for an operator, not a buyer. Digiflazz packs the
// cost price (HRG), its own wallet balance (SALDO) and the customer code (KP) into
// the same string as the transaction id:
//
//   TRXID:T261202LQBQ002537. REFID:PAY-MPEAYVLH. GAGAL, TX77327726/T261202LQBQ002537.
//   HRG:5. SALDO:95. KP:PLNTOKEN.123123244 TGL:2026-12-02 06:42:39 (kode gagal)
//
// Everything a buyer sees goes through here first, so a raw provider string can
// never leak margin or provider balance.

export type RedactedVendorResponse = {
  code: string;
  message: string;
  rc: string;
  rawTime: string;
  // The provider's own transaction id: it is the buyer's support reference, so it
  // survives redaction while the bookkeeping fields do not.
  trxId?: string;
};

type VendorResponseLike = {
  code?: string | null;
  message?: string | null;
  rc?: string | null;
  rawTime?: string | null;
  trxId?: string | null;
} | null | undefined;

// Fields a buyer may see. Any other key is internal and denied by default.
const allowedKeys = new Set([
  'TRXID',
  'REFID',
  'STATUS',
  'TGL',
  'TANGGAL',
  'WAKTU',
  'KODE',
  'RC',
  'PESAN',
  'MESSAGE',
]);

const allKeys = [
  ...allowedKeys,
  'HRG',
  'HARGA',
  'SALDO',
  'KP',
  'MODAL',
  'PRICE',
  'COST',
  'BIAYA',
  'SISA',
  'DEPOSIT',
  'TX',
];

const keyPattern = /\b([A-Za-z][A-Za-z _-]{0,15})\s*[:=]\s*/g;
const sensitiveInlinePattern = new RegExp(`\\b(${allKeys.slice(allowedKeys.size).join('|')})\\b\\s*[:=]`, 'i');
const statusWords = /\b(gagal|sukses|success|berhasil|pending|diproses|proses)\b/i;
const trailingNotePattern = /\s*\([^)]*\)\s*$/;
const edgeSeparatorPattern = /^[\s.,;:|/-]+|[\s.,;:|/-]+$/g;

/**
 * Keeps only the buyer-safe parts of a provider message: transaction id, reference
 * id, status, and timestamp. A message with no `KEY: value` structure is free text
 * (a provider error), so it is kept after any sensitive fragment is dropped.
 */
export function redactVendorMessage(raw: string | null | undefined, maxLength = 200) {
  const trimmed = raw?.trim();
  if (!trimmed) return '';

  const matches = [...trimmed.matchAll(keyPattern)];
  if (matches.length === 0) {
    // Free text is the whole answer, so it stays — unless it embeds bookkeeping.
    if (sensitiveInlinePattern.test(trimmed)) return '';
    const text = trimmed.replace(trailingNotePattern, '').trim();
    return text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}…` : text;
  }

  const kept: string[] = [];
  for (const [index, match] of matches.entries()) {
    const key = match[1].trim().toUpperCase().replace(/[-_ ]+/g, '');
    const start = (match.index ?? 0) + match[0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index : trimmed.length;
    // A value stops at the first separator; the rest of the segment belongs to the
    // provider's own bookkeeping, not to this field.
    const value = trimmed
      .slice(start, end)
      .split(/[.,;\n]/)[0]
      .replace(edgeSeparatorPattern, '')
      .replace(trailingNotePattern, '')
      .trim();
    if (!allowedKeys.has(key) || !value) continue;
    kept.push(`${key}: ${value}`);
  }

  // The provider's bare status word sits between fields, so it is read from the
  // raw string once; `code`/`rc` carry the machine-readable version.
  if (!kept.some((entry) => entry.startsWith('STATUS: '))) {
    const status = statusWords.exec(trimmed.replace(trailingNotePattern, ''));
    if (status) kept.push(`STATUS: ${status[1].toUpperCase()}`);
  }

  const text = kept.join(', ');
  if (!text) return '';
  return text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}…` : text;
}

/**
 * Buyer-safe view of a stored provider response. Internal bookkeeping
 * (`reconciliation`, `retryHistory`) never reaches the storefront.
 */
export function redactVendorResponse(
  vendorResponse: VendorResponseLike,
): RedactedVendorResponse | undefined {
  if (!vendorResponse) return undefined;
  const trxId = typeof vendorResponse.trxId === 'string'
    ? vendorResponse.trxId.trim()
    : '';
  const messageTrxId = /\bTRXID\s*:\s*([A-Za-z0-9._-]+)/i
    .exec(vendorResponse.message ?? '')?.[1]
    ?.replace(/[.]+$/, '')
    .slice(0, 100);
  return {
    code: typeof vendorResponse.code === 'string' ? vendorResponse.code : '',
    message: redactVendorMessage(vendorResponse.message),
    rc: typeof vendorResponse.rc === 'string' ? vendorResponse.rc : '',
    rawTime: typeof vendorResponse.rawTime === 'string' ? vendorResponse.rawTime : '',
    ...((trxId || messageTrxId) ? { trxId: trxId || messageTrxId } : {}),
  };
}
