import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveStoredVariant, resolveVariant } from '../src/lib/product-variant.ts';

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
