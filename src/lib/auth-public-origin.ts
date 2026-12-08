import { frontendApiSecretMatches, resolveTrustedOrigins } from './frontend-integration.ts';

export const authPublicOriginHeader = 'x-ppob-auth-origin';

export function resolveAuthPublicOrigin(headers: Headers, baseUrl: string, trustedOrigins: string[], secret?: string) {
  const base = new URL(baseUrl).origin;
  const supplied = headers.get(authPublicOriginHeader);
  if (supplied === null) return base;
  if (!secret || !frontendApiSecretMatches(headers.get('x-frontend-api-secret') ?? '', secret)) {
    throw new Error('INVALID_FRONTEND_API_SECRET');
  }
  if (!resolveTrustedOrigins(base, trustedOrigins).includes(supplied)) {
    throw new Error('INVALID_AUTH_PUBLIC_ORIGIN');
  }
  return supplied;
}

export function publicAuthRequest(request: Request, origin: string) {
  const url = new URL(request.url);
  const publicUrl = new URL(origin);
  url.protocol = publicUrl.protocol;
  url.host = publicUrl.host;
  const headers = new Headers(request.headers);
  headers.set('host', publicUrl.host);
  headers.delete('x-forwarded-host');
  headers.delete('x-forwarded-proto');
  headers.delete('forwarded');
  headers.delete(authPublicOriginHeader);
  headers.delete('x-frontend-api-secret');
  const init: RequestInit & { duplex?: 'half' } = {
    method: request.method,
    headers,
    redirect: request.redirect,
    signal: request.signal,
  };
  if (request.body) {
    init.body = request.body;
    init.duplex = 'half';
  }
  return new Request(url, init);
}
