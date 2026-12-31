import assert from 'node:assert/strict';
import test from 'node:test';
import { detectMobileOperator, normalizeMobileNumber } from '../src/lib/phone.ts';
import {
  hasGenericDestination,
  isPhoneDestinationCategory,
  normalizeOrderDestination,
  validateOrderDestination,
} from '../src/lib/order-input-validation.ts';

test('normalizes every phone format a buyer types to the local 08 form', () => {
  for (const input of [
    '088233600526',
    '6288233600526',
    '+6288233600526',
    '+62-882-33-600-526',
    '62 882 3360 0526',
    '88233600526',
  ]) {
    assert.equal(normalizeMobileNumber(input), '088233600526', input);
  }
});

test('rejects values that are not a usable mobile number', () => {
  assert.equal(normalizeMobileNumber(''), null);
  assert.equal(normalizeMobileNumber('123'), null);
  assert.equal(normalizeMobileNumber('abcdefghij'), null);
});

test('only phone categories are rewritten; game and PLN ids stay verbatim', () => {
  assert.equal(normalizeOrderDestination('pulsa', '+6288233600526'), '088233600526');
  assert.equal(normalizeOrderDestination('data', '6288233600526'), '088233600526');
  assert.equal(normalizeOrderDestination('ewallet', ' 088233600526 '), '088233600526');
  assert.equal(normalizeOrderDestination('Telfon', '+6288233600526'), '088233600526');
  assert.equal(normalizeOrderDestination('Telepon Rumah', '6288233600526'), '088233600526');
  assert.equal(normalizeOrderDestination('game', '6288233600526'), '6288233600526');
  assert.equal(normalizeOrderDestination('Mobile Legends', '6288233600526'), '6288233600526');
  assert.equal(normalizeOrderDestination('pln', '51234567890'), '51234567890');
  assert.equal(normalizeOrderDestination('Masa Aktif', '+6288233600526'), '088233600526');
  // An unusable phone value is left alone so validation can report it.
  assert.equal(normalizeOrderDestination('pulsa', '123'), '123');
});

test('validates Indonesian phone numbers for known and dynamic phone categories', () => {
  assert.equal(
    validateOrderDestination('pulsa', 'Telkomsel', '+6288233600526'),
    null,
  );
  assert.equal(
    validateOrderDestination('Telfon', 'Telkomsel', '088233600526'),
    null,
  );
  assert.equal(
    validateOrderDestination('Telepon Rumah', 'Provider', '123'),
    'INVALID_ORDER_DESTINATION',
  );
  assert.equal(validateOrderDestination('Masa Aktif', 'AXIS', '+6288233600526'), null);
  assert.equal(validateOrderDestination('TV', 'Provider TV', '12345678'), null);
  assert.equal(validateOrderDestination('TV', 'Provider TV', '12'), 'INVALID_ORDER_DESTINATION');
  assert.equal(
    validateOrderDestination('Mobile Legends', 'Mobile Legends', '6288233600526'),
    null,
  );
});

test('destination input policies target only phone and supported generic-number categories', () => {
  assert.equal(isPhoneDestinationCategory('Masa Aktif Kartu'), true);
  assert.equal(isPhoneDestinationCategory('ewallet'), true);
  assert.equal(hasGenericDestination('TV'), true);
  assert.equal(hasGenericDestination('Televisi'), true);
  assert.equal(hasGenericDestination('game'), false);
  assert.equal(hasGenericDestination('tagihan'), false);
});

test('detects the operator from a normalized prefix', () => {
  assert.equal(detectMobileOperator('088233600526'), 'Smartfren');
  assert.equal(detectMobileOperator('+62-812-3456-7890'), 'Telkomsel');
  assert.equal(detectMobileOperator('085151234567'), 'by.U');
  assert.equal(detectMobileOperator('6285151234567'), 'by.U');
  assert.equal(detectMobileOperator('+62 8515 123 4567'), 'by.U');
  assert.equal(detectMobileOperator('085171140818'), 'by.U');
  assert.equal(detectMobileOperator('0851'), null);
  assert.equal(detectMobileOperator('085123456789'), 'Telkomsel');
  assert.equal(detectMobileOperator('085212345678'), 'Telkomsel');
  assert.equal(detectMobileOperator('0817'), 'XL');
  assert.equal(detectMobileOperator('0895'), 'Tri');
  assert.equal(detectMobileOperator('0814'), 'Indosat');
  assert.equal(detectMobileOperator('088'), null);
  assert.equal(detectMobileOperator(''), null);
});
