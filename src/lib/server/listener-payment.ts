import 'server-only';

import {
  isListenerAccountId,
  isListenerApiKey,
  isListenerInvoiceId,
  isListenerPaymentAmount,
  parseListenerAccounts,
  parseListenerOrigin,
  parseListenerPayment,
  type ListenerEnvironment,
  type ListenerMethod,
} from '@/lib/listener-protocol';
import type { ListenerConfig } from './integration-settings';
import { UNIQUE_CODE_MAX, UNIQUE_CODE_MIN } from '../qris-policy';

export type ListenerPaymentInput = {
  invoiceId: string;
  amount: number;
  uniqueCode: number;
  method: ListenerMethod;
  accountId?: string;
};

type ListenerErrorCode = 'LISTENER_NOT_CONFIGURED' | 'LISTENER_INVALID_REQUEST' | 'LISTENER_ACCOUNT_REQUIRED' |
  'LISTENER_UNAVAILABLE' | 'LISTENER_INVALID_RESPONSE' | 'LISTENER_ORDER_CONFLICT' |
  'LISTENER_CANCEL_UNSUPPORTED' | 'LISTENER_REJECTED' | 'LISTENER_UNIQUE_AMOUNT_CONFLICT';

export class ListenerPaymentError extends Error {
  readonly code: ListenerErrorCode;
  readonly upstreamStatus: number | null;

  constructor(code: ListenerErrorCode, upstreamStatus: number | null = null) {
    super(code);
    this.name = 'ListenerPaymentError';
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

type ListenerCredentials = Pick<ListenerConfig, 'origin' | 'apiKey'> & { environment: ListenerEnvironment };

async function listenerRequest(config: ListenerCredentials, path: string, body?: Record<string, unknown>) {
  const origin = parseListenerOrigin(config.origin);
  if (!origin || !isListenerApiKey(config.apiKey, config.environment)) throw new ListenerPaymentError('LISTENER_NOT_CONFIGURED');
  try {
    return await fetch(`${origin}/api/v1${path}`, {
      headers: { 'X-API-Key': config.apiKey, Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new ListenerPaymentError('LISTENER_UNAVAILABLE');
  }
}

async function readListenerJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ListenerPaymentError('LISTENER_INVALID_RESPONSE', response.status);
  }
}

function failed(response: Response, body?: unknown) {
  const { status } = response;
  if (status === 409 && typeof body === 'object' && body !== null && !Array.isArray(body) &&
    'code' in body && body.code === 'UNIQUE_AMOUNT_CONFLICT') {
    return new ListenerPaymentError('LISTENER_UNIQUE_AMOUNT_CONFLICT', status);
  }
  return new ListenerPaymentError(status === 409 ? 'LISTENER_ORDER_CONFLICT'
    : status >= 500 || status === 408 || status === 429 ? 'LISTENER_UNAVAILABLE' : 'LISTENER_REJECTED', status);
}

export async function listListenerAccounts(config: ListenerCredentials) {
  const response = await listenerRequest(config, '/accounts');
  if (!response.ok) throw failed(response);
  const accounts = parseListenerAccounts(await readListenerJson(response));
  if (!accounts) throw new ListenerPaymentError('LISTENER_INVALID_RESPONSE', response.status);
  return accounts;
}

export async function checkListenerPayment(config: ListenerCredentials, invoiceId: string) {
  if (!isListenerInvoiceId(invoiceId)) throw new ListenerPaymentError('LISTENER_INVALID_REQUEST');
  const response = await listenerRequest(config, `/orders/${encodeURIComponent(invoiceId)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw failed(response);
  const payment = parseListenerPayment(await readListenerJson(response), invoiceId, config.environment);
  if (!payment) throw new ListenerPaymentError('LISTENER_INVALID_RESPONSE', response.status);
  return payment;
}

export async function cancelListenerPayment(config: ListenerCredentials, invoiceId: string) {
  if (!isListenerInvoiceId(invoiceId)) throw new ListenerPaymentError('LISTENER_INVALID_REQUEST');
  const response = await listenerRequest(config, `/orders/${encodeURIComponent(invoiceId)}/cancel`, {});
  if (response.status === 404) {
    const value = await readListenerJson(response);
    if (typeof value === 'object' && value !== null && !Array.isArray(value) &&
      'error' in value && value.error === 'ORDER_NOT_FOUND') return;
    throw new ListenerPaymentError('LISTENER_CANCEL_UNSUPPORTED', response.status);
  }
  if (!response.ok) throw failed(response);
  const value = await readListenerJson(response);
  if (typeof value !== 'object' || value === null || Array.isArray(value) ||
    !('invoice_id' in value) || value.invoice_id !== invoiceId ||
    !('status' in value) || value.status !== 'EXPIRED') {
    throw new ListenerPaymentError('LISTENER_INVALID_RESPONSE', response.status);
  }
}

export async function createListenerPayment(config: ListenerCredentials & Pick<ListenerConfig, 'qrisId'>, input: ListenerPaymentInput) {
  const { invoiceId, amount, uniqueCode, method } = input;
  let { accountId } = input;
  if (!isListenerInvoiceId(invoiceId) || !isListenerPaymentAmount(amount) ||
    !Number.isInteger(uniqueCode) || uniqueCode < UNIQUE_CODE_MIN || uniqueCode > UNIQUE_CODE_MAX ||
    (method !== 'qris' && method !== 'account') ||
    (accountId !== undefined && (method !== 'account' || !isListenerAccountId(accountId)))) {
    throw new ListenerPaymentError('LISTENER_INVALID_REQUEST');
  }
  if (method === 'qris' && !/^\d{4}$/.test(config.qrisId)) throw new ListenerPaymentError('LISTENER_NOT_CONFIGURED');
  if (method === 'account' && accountId === undefined) {
    const accounts = await listListenerAccounts(config);
    if (accounts.length !== 1) throw new ListenerPaymentError('LISTENER_ACCOUNT_REQUIRED');
    accountId = accounts[0].id;
  }

  function matchingPayment(value: unknown, environment: ListenerEnvironment) {
    const payment = parseListenerPayment(value, invoiceId, environment);
    return payment && payment.baseAmount === amount && payment.uniqueCode === uniqueCode &&
      payment.amount === amount + uniqueCode && payment.method === method &&
      (method !== 'account' || payment.account?.id === accountId) ? payment : null;
  }

  try {
    const response = await listenerRequest(config, '/orders', {
      invoice_id: invoiceId,
      amount,
      unique_code: uniqueCode,
      checkout_mode: 'embedded',
      payment_method: method,
      ...(method === 'qris' ? { qris_id: config.qrisId } : { account_id: accountId }),
    });
    const value = await readListenerJson(response);
    if (!response.ok) throw failed(response, value);
    const payment = matchingPayment(value, config.environment);
    if (!payment || (method === 'qris' && !payment.qrDataUrl && !payment.qrisPayload)) {
      throw new ListenerPaymentError('LISTENER_INVALID_RESPONSE', response.status);
    }
    return payment;
  } catch (error) {
    if (!(error instanceof ListenerPaymentError) || error.code === 'LISTENER_REJECTED' || error.code === 'LISTENER_NOT_CONFIGURED') throw error;
    // ponytail: GET confirms ambiguous creation but LISTENER omits QR assets from this endpoint. Recover the QR when upstream exposes it.
    const existing = await checkListenerPayment(config, invoiceId).catch(() => { throw error; });
    if (!existing) throw error;
    if (existing.baseAmount !== amount || existing.uniqueCode !== uniqueCode ||
      existing.amount !== amount + uniqueCode || existing.method !== method ||
      (method === 'account' && existing.account?.id !== accountId)) {
      throw new ListenerPaymentError('LISTENER_ORDER_CONFLICT', 409);
    }
    return existing;
  }
}
