import assert from 'node:assert/strict';
import test from 'node:test';

import { parseMediaId } from '../src/lib/media-manager.ts';

const folders = ['product-providers', 'promotions', 'payment-methods', 'store-profile'];
const id = 'promotions:11111111-1111-4111-8111-111111111111.webp';

test('media ids only parse a known folder and a generated image filename', () => {
  assert.deepEqual(parseMediaId(id, folders), {
    folder: 'promotions',
    filename: '11111111-1111-4111-8111-111111111111.webp',
  });
  assert.equal(parseMediaId(id, ['store-profile']), null);
  assert.equal(parseMediaId('promotions:../../secret.png', folders), null);
  assert.equal(parseMediaId('promotions:not-an-image.svg', folders), null);
  assert.equal(parseMediaId('promotions', folders), null);
});
