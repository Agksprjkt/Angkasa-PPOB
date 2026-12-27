import { validateWhatsAppProvider, validateWhatsAppMessage, whatsAppBaseUrl } from './whatsapp-config.ts';

type GowaConfig = { baseUrl?: string; username?: string; password?: string; deviceApiKey?: string; deviceId?: string };
function requestConfig(config: GowaConfig) {
  validateWhatsAppProvider('gowa', { gowaBaseUrl: config.baseUrl, gowaUsername: config.username, gowaPassword: config.password, gowaDeviceApiKey: config.deviceApiKey, gowaDeviceId: config.deviceId });
  return {
    base: whatsAppBaseUrl('GOWA_BASE_URL', config.baseUrl),
    headers: { Authorization: config.deviceApiKey
      ? `Bearer ${config.deviceApiKey.trim()}`
      : `Basic ${Buffer.from(`${config.username!.trim()}:${config.password!.trim()}`).toString('base64')}`, 'X-Device-Id': config.deviceId!.trim() },
  };
}
export function createGowaStatusRequest(config: GowaConfig) {
  const { base, headers } = requestConfig(config);
  return { url: new URL(`devices/${encodeURIComponent(config.deviceId!.trim())}/status`, base), init: { method: 'GET', headers, redirect: 'error' as const } };
}
export function createGowaTextRequest(phoneNumber: string, message: string, config: GowaConfig) {
  const { base, headers } = requestConfig(config);
  validateWhatsAppMessage(phoneNumber, message);
  return {
    url: new URL('send/message', base),
    init: { method: 'POST', redirect: 'error' as const, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: phoneNumber.replace(/^\+/, ''), message }) },
  };
}
