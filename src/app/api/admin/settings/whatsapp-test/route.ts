import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/server/auth';
import { getWhatsAppConfig } from '@/lib/server/integration-settings';
import { isWhatsAppProvider } from '@/lib/server/whatsapp-config';
import { testWhatsAppConnection } from '@/lib/server/whatsapp-delivery';
export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user.role !== 'admin') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => key !== 'provider') || !('provider' in body) || !isWhatsAppProvider(body.provider)) {
    return NextResponse.json({ error: 'INVALID_WHATSAPP_PROVIDER' }, { status: 400 });
  }
  try {
    const result = await testWhatsAppConnection(body.provider, await getWhatsAppConfig());
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'WHATSAPP_CONNECTION_CHECK_FAILED' }, { status: 503 });
  }
}
