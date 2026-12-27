import { createGowaStatusRequest, createGowaTextRequest } from './gowa-request.ts';
import { createOpenWaStatusRequest, createOpenWaTextRequest } from './openwa-request.ts';
import { isWhatsAppProvider, validateWhatsAppMessage, validateWhatsAppProvider, type WhatsAppConfig, type WhatsAppProviderId } from './whatsapp-config.ts';

export class WhatsAppDeliveryError extends Error {
  kind: 'safe' | 'rejected' | 'unknown';
  constructor(kind: 'safe' | 'rejected' | 'unknown') {
    super(kind === 'unknown' ? 'WHATSAPP_DELIVERY_UNKNOWN_DO_NOT_RETRY' : kind === 'safe' ? 'WHATSAPP_PROVIDER_UNAVAILABLE' : 'WHATSAPP_REQUEST_REJECTED');
    this.kind = kind;
  }
}
export function isWhatsAppDeliveryUnconfirmed(error: unknown) {
  return error instanceof WhatsAppDeliveryError && error.kind === 'unknown';
}
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export async function sendWithProvider(provider: WhatsAppProviderId, config: WhatsAppConfig, phone: string, message: string, transport: typeof fetch = fetch) {
  validateWhatsAppMessage(phone, message);
  validateWhatsAppProvider(provider, config);
  let url: string | URL;
  let init: RequestInit;
  if (provider === 'fonnte') {
    url = 'https://api.fonnte.com/send';
    const body = new FormData();
    body.set('target', phone.replace(/^\+/, '')); body.set('countryCode', '0'); body.set('message', message);
    init = { method: 'POST', headers: { Authorization: config.fonnteToken! }, body };
  } else {
    const request = provider === 'gowa'
      ? createGowaTextRequest(phone, message, { baseUrl: config.gowaBaseUrl, username: config.gowaUsername, password: config.gowaPassword, deviceApiKey: config.gowaDeviceApiKey, deviceId: config.gowaDeviceId })
      : createOpenWaTextRequest(phone, message, { apiUrl: config.openwaApiUrl, apiKey: config.openwaApiKey, sessionId: config.openwaSessionId });
    url = request.url; init = request.init;
  }
  try {
    const response = await transport(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    // Auth rejection and rate limiting explicitly reject before enqueue. Other errors
    // (including body-level failures) do not establish safe cross-provider retry.
    if ([401, 403, 429].includes(response.status)) throw new WhatsAppDeliveryError('safe');
    if (provider === 'openwa' && response.status === 409) {
      let body: unknown;
      try { body = await response.json(); } catch { throw new WhatsAppDeliveryError('unknown'); }
      // OpenWA reserves this code for requests safe to repeat before reaching the page.
      throw new WhatsAppDeliveryError(record(body) && body.code === 'ENGINE_PAGE_RELOADING' ? 'safe' : 'unknown');
    }
    if (!response.ok) throw new WhatsAppDeliveryError(response.status >= 400 && response.status < 500 && response.status !== 408 ? 'rejected' : 'unknown');
    const body: unknown = await response.json();
    if (record(body) && (body.status === false || body.success === false)) {
      throw new WhatsAppDeliveryError('rejected');
    }
    const accepted = record(body) && (provider === 'openwa'
      ? typeof body.messageId === 'string' && typeof body.timestamp === 'number' && Number.isFinite(body.timestamp)
      : provider === 'gowa'
        ? body.code === 'SUCCESS' && record(body.results) && typeof body.results.message_id === 'string' && Boolean(body.results.message_id)
        : body.status === true);
    if (!accepted) throw new WhatsAppDeliveryError('unknown');
  } catch (error) {
    if (error instanceof WhatsAppDeliveryError) throw error;
    throw new WhatsAppDeliveryError('unknown');
  }
}
export async function testWhatsAppConnection(provider: WhatsAppProviderId, config: WhatsAppConfig, transport: typeof fetch = fetch) {
  validateWhatsAppProvider(provider, config);
  if (provider === 'fonnte') return { connected: null, scope: 'configuration' as const };
  const request = provider === 'openwa'
    ? createOpenWaStatusRequest({ apiUrl: config.openwaApiUrl, apiKey: config.openwaApiKey, sessionId: config.openwaSessionId })
    : createGowaStatusRequest({ baseUrl: config.gowaBaseUrl, username: config.gowaUsername, password: config.gowaPassword, deviceApiKey: config.gowaDeviceApiKey, deviceId: config.gowaDeviceId });
  const response = await transport(request.url, { ...request.init, signal: AbortSignal.timeout(5_000), cache: 'no-store' });
  if (!response.ok) return { connected: false, scope: 'device' as const };
  const body: unknown = await response.json();
  if (provider === 'openwa') return { connected: record(body) && body.id === config.openwaSessionId?.trim() && body.status === 'ready' && body.engineLoaded === true && body.restriction === null, scope: 'device' as const };
  return { connected: record(body) && body.code === 'SUCCESS' && record(body.results) && body.results.is_connected === true && body.results.is_logged_in === true, scope: 'device' as const };
}
export type FailoverState = { active: WhatsAppProviderId; failures: number; probeAfter: number };
export type DeliveryStore = {
  acquire: () => Promise<FailoverState>;
  save: (state: FailoverState) => Promise<void>;
  release: () => Promise<void>;
};
export async function deliverWhatsApp(config: WhatsAppConfig, phone: string, message: string, store: DeliveryStore, send = sendWithProvider, health = testWhatsAppConnection, now = Date.now) {
  validateWhatsAppMessage(phone, message);
  if (!isWhatsAppProvider(config.provider)) throw new Error('WHATSAPP_PRIMARY_REQUIRED');
  const primary = config.provider;
  validateWhatsAppProvider(primary, config);
  const backup = isWhatsAppProvider(config.backupProvider) && config.backupProvider !== primary ? config.backupProvider : null;
  if (backup) validateWhatsAppProvider(backup, config);
  const state = await store.acquire();
  try {
    let active = state.active;
    if (active !== primary && active !== backup) throw new Error('WHATSAPP_STATE_INVALID');
    if (active !== primary && now() >= state.probeAfter) {
      state.probeAfter = now() + 60_000;
      await store.save(state);
      if (primary === 'fonnte') active = primary; // Candidate, not proof of health.
      else {
        try { if ((await health(primary, config)).connected === true) active = primary; } catch { /* Keep backup when status is unknown. */ }
      }
    }
    if (active === primary && state.failures >= 2 && !backup && now() < state.probeAfter) throw new Error('WHATSAPP_BACKUP_REQUIRED');
    try {
      await send(active, config, phone, message);
    } catch (error) {
      if (!(error instanceof WhatsAppDeliveryError) || error.kind !== 'safe' || active !== primary) throw error;
      state.failures = Math.min(2, state.failures + 1);
      state.probeAfter = now() + 60_000;
      if (state.failures >= 2 && backup) state.active = backup;
      await store.save(state);
      if (state.failures < 2) throw error;
      if (!backup) throw new Error('WHATSAPP_BACKUP_REQUIRED');
      await send(backup, config, phone, message);
      return;
    }
    if (active === primary) {
      state.active = primary; state.failures = 0; state.probeAfter = 0;
      // Delivery already succeeded. Persistence failure must never invite a resend.
      try { await store.save(state); } catch { console.error('[WHATSAPP_SUCCESS_STATE_SAVE_FAILED]'); }
    }
  } finally {
    try { await store.release(); } catch { console.error('[WHATSAPP_STATE_RELEASE_FAILED]'); }
  }
}
