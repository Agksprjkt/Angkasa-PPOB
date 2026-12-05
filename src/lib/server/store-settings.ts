import 'server-only';

import { eq } from 'drizzle-orm';
import { getDatabase } from '@/lib/server/db/client';
import { storeSettings } from '@/lib/server/db/schema';
import { DEFAULT_STORE_NAME } from '@/lib/store-branding';
import { normalizeSocialLinks, withSupportPhoneFallback } from '@/lib/social-links';

export const defaultStoreSettings = {
  id: 'default',
  storeName: DEFAULT_STORE_NAME,
  tagline: '',
  description: '',
  supportPhone: '',
  contactEmail: '',
  businessAddress: '',
  logoFile: null,
  iconFile: null,
  faviconFile: null,
  socialLinks: '[]',
  seoTitle: '',
  seoDescription: '',
  googleSiteVerification: '',
  bingSiteVerification: '',
  indexNowKey: null,
};

export async function getStoreSettings() {
  const db = getDatabase();
  const read = () => db.select().from(storeSettings)
    .where(eq(storeSettings.id, defaultStoreSettings.id)).limit(1);
  const [existing] = await read();
  if (existing) return existing;
  await db.insert(storeSettings).values(defaultStoreSettings)
    .onConflictDoNothing({ target: storeSettings.id });
  const [settings] = await read();
  if (!settings) throw new Error('STORE_SETTINGS_UNAVAILABLE');
  return settings;
}

// Public contact links, with the legacy supportPhone promoted to a WhatsApp entry
// when no explicit contacts exist yet.
export function getStoreSocialLinks(settings: Pick<typeof storeSettings.$inferSelect, 'socialLinks' | 'supportPhone'>) {
  let parsed: unknown = [];
  try {
    parsed = JSON.parse(settings.socialLinks || '[]');
  } catch {
    parsed = [];
  }
  return withSupportPhoneFallback(
    normalizeSocialLinks(parsed),
    settings.supportPhone,
  );
}
