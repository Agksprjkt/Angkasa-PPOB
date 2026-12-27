import { validateWhatsAppProvider, validateWhatsAppMessage, whatsAppBaseUrl } from './whatsapp-config.ts';
function requiredValue(name: string, value: string | undefined): string {
  const resolved = value?.trim();
  if (!resolved) {
    throw new Error(`Configure ${name} in the server environment or admin dashboard`);
  }
  return resolved;
}

export function createOpenWaTextRequest(
  phoneNumber: string,
  text: string,
  config: { apiUrl?: string; apiKey?: string; sessionId?: string },
) {
  validateWhatsAppProvider('openwa', { openwaApiUrl: config.apiUrl, openwaApiKey: config.apiKey, openwaSessionId: config.sessionId });
  validateWhatsAppMessage(phoneNumber, text);
  const sessionId = encodeURIComponent(
    requiredValue('OPENWA_SESSION_ID', config.sessionId),
  );
  const url = new URL(
    `api/sessions/${sessionId}/messages/send-text`,
    whatsAppBaseUrl('OPENWA_API_URL', config.apiUrl),
  );

  return {
    url,
    init: {
      method: 'POST',
      redirect: 'error' as const,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': requiredValue('OPENWA_API_KEY', config.apiKey),
      },
      body: JSON.stringify({
        chatId: `${phoneNumber.replace(/\D/g, '')}@c.us`,
        text,
      }),
    },
  };
}

export function createOpenWaStatusRequest(config: { apiUrl?: string; apiKey?: string; sessionId?: string }) {
  validateWhatsAppProvider('openwa', { openwaApiUrl: config.apiUrl, openwaApiKey: config.apiKey, openwaSessionId: config.sessionId });
  return {
    url: new URL('api/sessions/' + encodeURIComponent(config.sessionId!.trim()), whatsAppBaseUrl('OPENWA_API_URL', config.apiUrl)),
    init: { method: 'GET', redirect: 'error' as const, headers: { 'X-API-Key': config.apiKey!.trim() } },
  };
}
