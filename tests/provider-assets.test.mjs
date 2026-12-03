import assert from 'node:assert/strict';
import test from 'node:test';

import {
  collectProviderAssetReferences,
  getProviderAssetFilename,
} from '../src/lib/provider-assets.ts';

const iconUrl = '/api/product-provider-assets/11111111-1111-4111-8111-111111111111.png';
const coverUrl = '/api/product-provider-assets/22222222-2222-4222-8222-222222222222.webp';

test('provider asset URLs accept only a single generated image filename', () => {
  assert.equal(getProviderAssetFilename(iconUrl), '11111111-1111-4111-8111-111111111111.png');
  assert.equal(getProviderAssetFilename('/api/product-provider-assets/not-an-image.svg'), null);
  assert.equal(getProviderAssetFilename('/api/product-provider-assets/../secret.png'), null);
  assert.equal(getProviderAssetFilename('https://example.test/image.png'), null);
  assert.equal(getProviderAssetFilename(null), null);
});

test('asset references are deduplicated and report current icon and cover uses', () => {
  assert.deepEqual(
    collectProviderAssetReferences([
      { iconUrl, coverUrl },
      { iconUrl, coverUrl: null },
      { iconUrl: '/external/provider.png', coverUrl: null },
    ]),
    [
      {
        url: iconUrl,
        iconUses: 2,
        coverUses: 0,
      },
      {
        url: coverUrl,
        iconUses: 0,
        coverUses: 1,
      },
    ],
  );
});
