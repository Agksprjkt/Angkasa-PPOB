import { NextRequest, NextResponse } from 'next/server';
import { validatePurchasePhone } from '@/lib/phone-purchase';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const headers = { 'Cache-Control': 'no-store' };
  if (Number(request.headers.get('content-length') ?? 0) > 1_024) {
    return NextResponse.json({ error: 'REQUEST_TOO_LARGE' }, { status: 413, headers });
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400, headers });
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
    Object.keys(payload).some((key) => key !== 'phoneNumber')) {
    return NextResponse.json({ error: 'INVALID_REQUEST_BODY' }, { status: 400, headers });
  }
  const result = validatePurchasePhone((payload as Record<string, unknown>).phoneNumber);
  return NextResponse.json(result ? { valid: true, ...result } : { valid: false, error: 'INVALID_PHONE_NUMBER' }, {
    status: result ? 200 : 400, headers,
  });
}
