import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  return NextResponse.json({
    available: false,
    qrisAvailable: false,
    accounts: [],
    allowGuestOrders: false,
  }, { headers });
}

export async function POST() {
  return NextResponse.json({ error: 'LISTENER_ORDER_TEMPORARILY_UNAVAILABLE' }, { status: 503, headers });
}
