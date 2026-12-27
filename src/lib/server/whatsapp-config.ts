export type WhatsAppProviderId = 'fonnte' | 'openwa' | 'gowa';
export type WhatsAppConfig = {
  provider?: string; backupProvider?: string; revision?: string;
  fonnteToken?: string; openwaApiUrl?: string; openwaApiKey?: string; openwaSessionId?: string;
  gowaBaseUrl?: string; gowaUsername?: string; gowaPassword?: string; gowaDeviceApiKey?: string; gowaDeviceId?: string;
};
export function isWhatsAppProvider(value: unknown): value is WhatsAppProviderId {
  return value === 'fonnte' || value === 'openwa' || value === 'gowa';
}
export function requiredWhatsAppValue(name: string, value?: string) {
  if (!value?.trim() || /[\x00-\x1f\x7f]/.test(value)) throw new Error(`INVALID_${name}`);
  return value.trim();
}
export function whatsAppBaseUrl(name: string, value?: string) {
  const url = new URL(requiredWhatsAppValue(name, value));
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error(`INVALID_${name}`);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error(`${name.replace(/_BASE_URL$/, '')}_HTTPS_REQUIRED`);
  url.pathname = url.pathname.replace(/\/+$/, '') + '/';
  return url;
}
export function validateWhatsAppProvider(provider: WhatsAppProviderId, config: WhatsAppConfig) {
  if (provider === 'fonnte') requiredWhatsAppValue('FONNTE_TOKEN', config.fonnteToken);
  if (provider === 'openwa') {
    requiredWhatsAppValue('OPENWA_SESSION_ID', config.openwaSessionId);
    requiredWhatsAppValue('OPENWA_API_KEY', config.openwaApiKey);
    whatsAppBaseUrl('OPENWA_API_URL', config.openwaApiUrl);
  }
  if (provider === 'gowa') {
    whatsAppBaseUrl('GOWA_BASE_URL', config.gowaBaseUrl);
    if (config.gowaDeviceApiKey) {
      const key = requiredWhatsAppValue('GOWA_DEVICE_API_KEY', config.gowaDeviceApiKey);
      if (!/^[A-Za-z0-9._~+/-]+=*$/.test(key)) throw new Error('INVALID_GOWA_DEVICE_API_KEY');
    } else {
      const username = requiredWhatsAppValue('GOWA_USERNAME', config.gowaUsername);
      if (username.includes(':')) throw new Error('INVALID_GOWA_USERNAME');
      requiredWhatsAppValue('GOWA_PASSWORD', config.gowaPassword);
    }
    const device = requiredWhatsAppValue('GOWA_DEVICE_ID', config.gowaDeviceId);
    if (device === '.' || device === '..' || /[^\x20-\x7e]/.test(device)) throw new Error('INVALID_GOWA_DEVICE_ID');
  }
}
export function validateWhatsAppMessage(phone: string, message: string) {
  if (!/^\+?[1-9]\d{7,14}$/.test(phone)) throw new Error('INVALID_WHATSAPP_RECIPIENT');
  if (!message.trim()) throw new Error('INVALID_WHATSAPP_MESSAGE');
}
