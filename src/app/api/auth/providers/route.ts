import { NextResponse } from 'next/server';
import {
  getEmailSettings,
  getGoogleOAuthSettings,
} from '@/lib/server/system-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const google = getGoogleOAuthSettings();
  const email = getEmailSettings();
  return NextResponse.json(
    {
      google: google.enabled && Boolean(google.clientId && google.clientSecret),
      email: Boolean(email.resendApiKey && email.fromAddress),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
