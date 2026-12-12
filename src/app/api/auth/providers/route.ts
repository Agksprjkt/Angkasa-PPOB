import { NextResponse } from 'next/server';
import {
  getEmailSettings,
  getGoogleOAuthSettings,
  getTurnstileSettings,
} from '@/lib/server/system-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const google = getGoogleOAuthSettings();
  const email = getEmailSettings();
  const turnstile = getTurnstileSettings();
  return NextResponse.json(
    {
      google: google.enabled && Boolean(google.clientId && google.clientSecret),
      email: Boolean(email.resendApiKey && email.fromAddress),
      turnstileSiteKey: turnstile.siteKey,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
