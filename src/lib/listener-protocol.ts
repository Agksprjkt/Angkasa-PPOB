export type ListenerEnvironment = 'sandbox' | 'production';
export type ListenerMethod = 'qris' | 'account';

export interface ListenerAccount {
  id: string;
  name: string;
  bank: string;
  accountNumber: string;
}

export interface ListenerPayment {
  invoiceId: string;
  amount: number;
  baseAmount: number;
  uniqueCode: number;
  method: ListenerMethod;
  environment: ListenerEnvironment;
  status: 'PENDING' | 'PAID' | 'EXPIRED';
  expiresAt: string;
  paidAt: string | null;
  qrDataUrl: string | null;
  qrisPayload: string | null;
  account: ListenerAccount | null;
}

export function parseListenerOrigin(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.href === `${url.origin}/`) return url.origin;
  } catch {
    return null;
  }
  return null;
}

export function isListenerApiKey(value: string, environment?: ListenerEnvironment) {
  const match = /^qpk_(live|sandbox)_[a-f0-9]{64}$/.exec(value);
  return Boolean(match && (!environment || match[1] === (environment === 'production' ? 'live' : 'sandbox')));
}

export function isListenerInvoiceId(value: unknown): value is string {
  return typeof value === 'string' && /^[\w.-]{1,80}$/.test(value) && value !== '.' && value !== '..';
}

export function isListenerPaymentAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
}

export function isListenerAccountId(value: unknown): value is string {
  return text(value, 80) && value === value.trim();
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function timestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function parseListenerPayment(value: unknown, invoiceId: string, environment: ListenerEnvironment): ListenerPayment | null {
  const row = record(value);
  if (!row || row.invoice_id !== invoiceId || (row.environment !== undefined && row.environment !== environment)) return null;
  const { amount, base_amount: baseAmount, status, payment_method: method, expires_at: expiresAt, paid_at: paidAt,
    qr_data_url: qrDataUrl, qris_payload: qrisPayload, unique_code: uniqueCode } = row;
  if (!isListenerPaymentAmount(amount) || !isListenerPaymentAmount(baseAmount) ||
    (status !== 'PENDING' && status !== 'PAID' && status !== 'EXPIRED') ||
    !timestamp(expiresAt) || (status === 'PAID' ? !timestamp(paidAt) : paidAt != null)) return null;

  let account: ListenerAccount | null = null;
  if (method === 'account') {
    const { account_id: id, account_name: name, account_bank: bank, account_number: accountNumber } = row;
    if (!isListenerAccountId(id) || !text(name, 80) || (bank != null && !text(bank, 60)) ||
      !text(accountNumber, 40) || typeof uniqueCode !== 'number' || !Number.isInteger(uniqueCode) ||
      !((uniqueCode === 0 && amount === baseAmount) ||
        (uniqueCode >= 1 && uniqueCode <= 999 && amount - baseAmount === uniqueCode)) ||
      qrDataUrl != null || qrisPayload != null) return null;
    account = { id, name, bank: bank ?? '', accountNumber };
  } else if (method === 'qris') {
    if (typeof uniqueCode !== 'number' || !Number.isInteger(uniqueCode) || uniqueCode < 1 || uniqueCode > 999 ||
      amount - baseAmount !== uniqueCode ||
      (qrDataUrl != null && (!text(qrDataUrl, 262_144) || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(qrDataUrl))) ||
      (qrisPayload != null && (!text(qrisPayload, 4096) || !qrisPayload.startsWith('000201')))) return null;
  } else {
    return null;
  }

  return { invoiceId, environment, method, amount, baseAmount, uniqueCode, expiresAt, status,
    paidAt: typeof paidAt === 'string' ? paidAt : null,
    qrDataUrl: typeof qrDataUrl === 'string' ? qrDataUrl : null,
    qrisPayload: typeof qrisPayload === 'string' ? qrisPayload : null, account };
}

export function parseListenerAccounts(value: unknown) {
  if (!Array.isArray(value)) return null;
  const accounts: { id: string; name: string; bank: string; accountNumberMasked: string }[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    const row = record(item);
    if (!row) return null;
    const { id, name, bank, account_number_masked: masked } = row;
    if (!isListenerAccountId(id) || ids.has(id) || !text(name, 80) ||
      (bank != null && !text(bank, 60)) || (masked != null && !text(masked, 40))) return null;
    ids.add(id);
    accounts.push({ id, name, bank: bank ?? '', accountNumberMasked: masked ?? '' });
  }
  return accounts;
}
