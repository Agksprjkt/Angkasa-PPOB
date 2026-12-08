import { toNextJsHandler } from 'better-auth/next-js';
import { NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { authLimitKey, authLimitRuleFor } from '@/lib/server/auth-rate-limit';
import { clientAddress, consumeRateLimit } from '@/lib/server/rate-limit';

import { publicAuthRequest, resolveAuthPublicOrigin, authPublicOriginHeader } from '@/lib/auth-public-origin';
import { getAuthSettings } from '@/lib/server/system-config';
import { getIntegrationConfig } from '@/lib/server/integration-settings';

export const runtime = 'nodejs';

const handlers = () => toNextJsHandler(getAuth());

async function handleAuth(request: Request) {
  const settings = getAuthSettings();
  const secret = request.headers.has(authPublicOriginHeader)
    ? (await getIntegrationConfig()).values.frontendApiSecret
    : undefined;
  let origin: string;
  try {
    origin = resolveAuthPublicOrigin(request.headers, settings.baseUrl, settings.trustedOrigins, secret);
  } catch {
    return NextResponse.json({ error: 'INVALID_AUTH_PUBLIC_ORIGIN' }, { status: 403 });
  }
  const publicRequest = publicAuthRequest(request, origin);
  return request.method === 'GET' ? handlers().GET(publicRequest) : handlers().POST(publicRequest);
}

// Runs before better-auth so a brute-force attempt is rejected even when the auth
// instance cannot resolve the client IP through the proxy chain.
async function guarded(request: Request) {
  const rule = authLimitRuleFor(new URL(request.url).pathname);
  if (rule) {
    const allowed = await consumeRateLimit(
      authLimitKey(new URL(request.url).pathname, clientAddress(request)),
      rule.rule.max,
      rule.rule.windowMs,
    );
    if (!allowed) {
      return NextResponse.json(
        { error: 'RATE_LIMITED', message: 'Terlalu banyak percobaan. Coba lagi nanti.' },
        { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '600' } },
      );
    }
  }
  return null;
}

export const GET = async (request: Request) => {
  const limited = await guarded(request);
  if (limited) return limited;
  return handleAuth(request);
};

export const POST = async (request: Request) => {
  const limited = await guarded(request);
  if (limited) return limited;
  return handleAuth(request);
};
