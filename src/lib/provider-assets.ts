const providerAssetPrefix = '/api/product-provider-assets/';
const providerAssetFilenamePattern = /^[\da-f-]{36}\.(jpg|png|webp)$/i;

export function getProviderAssetFilename(assetUrl: unknown) {
  if (typeof assetUrl !== 'string' || !assetUrl.startsWith(providerAssetPrefix)) {
    return null;
  }
  const encodedFilename = assetUrl.slice(providerAssetPrefix.length);
  if (!encodedFilename || encodedFilename.includes('/')) return null;

  try {
    const filename = decodeURIComponent(encodedFilename);
    return providerAssetFilenamePattern.test(filename) ? filename : null;
  } catch {
    return null;
  }
}

export type ProviderAssetReference = {
  url: string;
  iconUses: number;
  coverUses: number;
};

export function collectProviderAssetReferences(
  settings: readonly { iconUrl: string | null; coverUrl: string | null }[],
): ProviderAssetReference[] {
  const assets = new Map<string, ProviderAssetReference>();
  for (const setting of settings) {
    for (const [kind, url] of [
      ['icon', setting.iconUrl],
      ['cover', setting.coverUrl],
    ] as const) {
      if (typeof url !== 'string' || !getProviderAssetFilename(url)) continue;
      const current = assets.get(url) ?? { url, iconUses: 0, coverUses: 0 };
      if (kind === 'icon') current.iconUses += 1;
      else current.coverUses += 1;
      assets.set(url, current);
    }
  }
  return [...assets.values()].sort((a, b) => a.url.localeCompare(b.url));
}
