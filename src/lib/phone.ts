export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, '');
  const normalized = value.trim().startsWith('+')
    ? `+${digits}`
    : digits.startsWith('0')
      ? `+62${digits.slice(1)}`
      : `+${digits}`;
  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}

// Vendors expect the local `08…` form. Buyers type `08…`, `628…`, `+628…`, or a
// dashed/space-separated variant, so every order normalises once before it is
// stored or sent to a provider.
function toLocalDigits(value: string) {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
}

export function normalizeMobileNumber(value: string): string | null {
  const local = toLocalDigits(value);
  return /^0\d{8,13}$/.test(local) ? local : null;
}

const operatorPrefixes: [string, string[]][] = [
  ['Telkomsel', ['0811', '0812', '0813', '0821', '0822', '0823', '0851', '0852', '0853']],
  ['Indosat', ['0814', '0815', '0816', '0855', '0856', '0857', '0858']],
  ['AXIS', ['0831', '0832', '0833', '0838']],
  ['XL', ['0817', '0818', '0819', '0859', '0877', '0878']],
  ['Tri', ['0895', '0896', '0897', '0898', '0899']],
  ['Smartfren', ['0881', '0882', '0883', '0884', '0885', '0886', '0887', '0888', '0889']],
];

// Best effort only: number portability means a prefix is a hint, never proof.
export function detectMobileOperator(value: string): string | null {
  const local = toLocalDigits(value);
  if (local.length < 4) return null;
  if (local.startsWith('08515') || local.startsWith('08517')) return 'by.U';
  // 0851 is shared by Telkomsel and by.U; wait for the fifth digit.
  if (local === '0851') return null;
  const prefix = local.slice(0, 4);
  for (const [operator, prefixes] of operatorPrefixes) {
    if (prefixes.includes(prefix)) return operator;
  }
  return null;
}
