import { NextResponse } from 'next/server';
import { getStoreSettings, getStoreSocialLinks } from '@/lib/server/store-settings';
import { getOperationalHours } from '@/lib/server/operational-hours-config';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const settings = await getStoreSettings();
    const socialLinks = getStoreSocialLinks(settings);    const iconFile = settings.iconFile ?? settings.logoFile;
    const faviconFile = settings.faviconFile ?? iconFile;
    return NextResponse.json({
      storeName: settings.storeName,
      tagline: settings.tagline,
      description: settings.description,
      supportPhone: settings.supportPhone,
      contactEmail: settings.contactEmail,
      businessAddress: settings.businessAddress,
      logoUrl: settings.logoFile
        ? `/api/store-assets/${encodeURIComponent(settings.logoFile)}`
        : null,
      iconUrl: iconFile
        ? `/api/store-assets/${encodeURIComponent(iconFile)}`
        : null,
      faviconUrl: faviconFile
        ? `/api/store-assets/${encodeURIComponent(faviconFile)}`
        : null,
      socialLinks,
      seoTitle: settings.seoTitle,
      seoDescription: settings.seoDescription,
      ogTitle: settings.ogTitle,
      ogDescription: settings.ogDescription,
      ogImageUrl: settings.ogImageFile
        ? `/api/store-assets/${encodeURIComponent(settings.ogImageFile)}`
        : null,
      seoNoIndex: settings.seoNoIndex,
      // Window hours only; whether the cutoff is active right now is recomputed
      // on every order request, not trusted from this cached response.
      operationalHours: getOperationalHours(),
    }, {
      headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' },
    });
  } catch (error) {
    console.error('[STORE_SETTINGS_PUBLIC_GET_FAILED]', error);
    return NextResponse.json({ error: 'STORE_SETTINGS_UNAVAILABLE' }, { status: 503 });
  }
}
