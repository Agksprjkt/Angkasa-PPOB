import assert from 'node:assert/strict';
import test from 'node:test';

import { fitProductTypeOptions, resolveStoredVariant, resolveVariant } from '../src/lib/product-variant.ts';
import { getGameProductGroup, buildGameProductGroups } from '../src/lib/game-product-group.ts';

test('game pills only list groups that hold a product', () => {
  assert.deepEqual(
    buildGameProductGroups([
      { name: 'Free Fire 5 Diamond', variant: 'Free Fire ID Fast' },
      { name: 'Mingguan + 20 Diamond', variant: 'Free Fire Membership' },
      { name: '3 Diamonds', variant: 'Mobile Legends ID Promo' },
    ]),
    [
      { label: 'Semua', count: 3 },
      { label: 'Promo', count: 1 },
      { label: 'Membership', count: 1 },
      { label: 'Lainnya', count: 1 },
    ],
  );
});

test('an empty group gets no pill and Semua stays the only option', () => {
  assert.deepEqual(
    buildGameProductGroups([{ name: 'Free Fire 5 Diamond', variant: null }]),
    [
      { label: 'Semua', count: 1 },
      { label: 'Lainnya', count: 1 },
    ],
  );
  assert.deepEqual(buildGameProductGroups([]), [{ label: 'Semua', count: 0 }]);
});

test('a provider selling only plain nominals exposes no named group', () => {
  // Free Fire currently has no promo/membership row, so the row would read
  // "Semua (4) Lainnya (4)" — nothing to filter.
  const groups = buildGameProductGroups([
    { name: 'Free Fire 12 Diamond' },
    { name: 'Free Fire 50 Diamond' },
  ]);
  assert.deepEqual(groups, [
    { label: 'Semua', count: 2 },
    { label: 'Lainnya', count: 2 },
  ]);
  assert.equal(groups.some((group) => group.label === 'Promo'), false);
});

test('a game group is read from the variant, not only from the name', () => {
  assert.equal(
    getGameProductGroup({ name: 'Mingguan + 20 Diamond', variant: 'Free Fire Membership' }),
    'Membership',
  );
  assert.equal(
    getGameProductGroup({ name: '3 Diamonds (3 + 0 Bonus)', variant: 'Mobile Legends ID Promo' }),
    'Promo',
  );
  assert.equal(
    getGameProductGroup({ name: 'MOBILE LEGENDS Weekly Diamond Pass', variant: null }),
    'Membership',
  );
  assert.equal(
    getGameProductGroup({ name: 'Free Fire 12 Diamond', variant: 'Free Fire ID Fast' }),
    'Lainnya',
  );
});

test('reads the vendor type when the price list provides one', () => {
  assert.deepEqual(
    resolveVariant({ type: 'Combo Lite', productName: 'XL Combo Lite S', category: 'data' }),
    { variant: 'Combo Lite', source: 'type' },
  );
});

test('falls back to a keyword in the name when the type is missing or generic', () => {
  for (const type of [null, '', 'umum', 'REGULER']) {
    assert.deepEqual(
      resolveVariant({ type, productName: 'Indosat Freedom Internet 2.5 GB 5 Hari', category: 'data' }),
      { variant: 'Freedom Internet', source: 'name' },
    );
  }
  assert.equal(
    resolveVariant({ productName: 'Indosat Yellow 1 GB 1 Hari', category: 'data' }).variant,
    'Yellow',
  );
});

test('prefers the longest keyword so a specific series wins', () => {
  assert.equal(
    resolveVariant({ productName: 'XL Xtra Combo VIP Plus 10 GB', category: 'data' }).variant,
    'Xtra Combo Vip Plus',
  );
  assert.equal(
    resolveVariant({ productName: 'XL Xtra Combo Flex S 28 Hari', category: 'data' }).variant,
    'Xtra Combo Flex',
  );
});

test('leaves flat categories without a type', () => {
  for (const category of ['pulsa', 'pln', 'ewallet', 'game', 'tagihan']) {
    assert.deepEqual(
      resolveVariant({ type: 'Combo', productName: 'Indosat Freedom 3 GB', category }),
      { variant: null, source: 'none' },
    );
  }
});

test('type chips only reserve space for disclosure when options overflow', () => {
  assert.deepEqual(fitProductTypeOptions([70, 90], 168, 8, 130, 0), [0, 1]);
  assert.deepEqual(fitProductTypeOptions([60, 60, 60, 60, 60], 334, 8, 130, 0), [0, 1, 2, 3, 4]);
  assert.deepEqual(fitProductTypeOptions([60, 200, 60, 60, 60], 334, 8, 130, 0), [0, 2, 3]);
  assert.deepEqual(fitProductTypeOptions([60, 60, 60, 60, 120], 334, 8, 130, 4), [0, 4]);
});

test('stored game variants remain available to admin custom type fields', () => {
  assert.equal(
    resolveStoredVariant({ variant: 'Free Fire ID Fast', name: 'Free Fire 5 Diamond', category: 'game' }),
    'Free Fire ID Fast',
  );
  assert.equal(resolveStoredVariant({ variant: 'Reguler', name: 'Pulsa 10.000', category: 'pulsa' }), 'Reguler');
});

test('a stored variant always wins over the name keyword', () => {
  assert.equal(
    resolveStoredVariant({ variant: 'Happy Special', name: 'Tri Data Happy 1.5 GB 1 Hari', category: 'data' }),
    'Happy Special',
  );
  assert.equal(
    resolveStoredVariant({ variant: '  Yellow  ', name: 'Indosat Freedom 3 GB', category: 'data' }),
    'Yellow',
  );
});

test('rows synced before a keyword existed still resolve a type on read', () => {
  assert.equal(
    resolveStoredVariant({ variant: null, name: 'Indosat Freedom Internet 3 GB 3 Hari', category: 'data' }),
    'Freedom Internet',
  );
  assert.equal(
    resolveStoredVariant({ name: 'Tri Data Happy 3 GB 3 Hari', category: 'data' }),
    'Happy',
  );
  assert.equal(
    resolveStoredVariant({ variant: null, name: 'Axis Data SS 2 GB 3 Hari', category: 'data' }),
    null,
  );
});
