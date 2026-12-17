import type { ProductCategory } from '@/types/ppob';
import { normalizeMobileNumber } from './phone.ts';

const phoneDestinationCategories = new Set([
  'pulsa',
  'data',
  'voucher',
  'ewallet',
]);

const phoneCategoryKeywords = [
  'handphone',
  'nelpon',
  'phone',
  'seluler',
  'telepon',
  'telfon',
  'telpon',
];

function isPhoneDestinationCategory(category: ProductCategory) {
  const normalized = category.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]/g, '');
  return phoneDestinationCategories.has(normalized) ||
    phoneCategoryKeywords.some((keyword) => normalized.includes(keyword));
}

// Providers only understand the local `08…` form, so a phone destination is
// rewritten once here instead of in every caller.
export function normalizeOrderDestination(category: ProductCategory, destination: string) {
  const trimmed = destination.trim();
  if (!isPhoneDestinationCategory(category)) return trimmed;
  return normalizeMobileNumber(trimmed) ?? trimmed;
}

export function gameRequiresServerZone(operator: string) {
  const normalized = operator.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]/g, '');
  return normalized === 'mlbb' || normalized.includes('mobilelegends');
}

export function validateOrderDestination(
  category: ProductCategory,
  operator: string,
  destination: string,
  serverZoneId?: string | null,
) {
  const target = destination.trim();
  if (serverZoneId && category !== 'game') {
    return 'INVALID_GAME_SERVER_ID';
  }
  if (isPhoneDestinationCategory(category)) {
    return normalizeMobileNumber(target) ? null : 'INVALID_ORDER_DESTINATION';
  }
  if (category === 'pln') {
    return validatePlnMeterNumber(target) ? null : 'INVALID_PLN_METER_NUMBER';
  }
  if (category !== 'game') {
    return target.length >= 3 && target.length <= 128
      ? null
      : 'INVALID_ORDER_DESTINATION';
  }

  if (!/^[a-zA-Z0-9._-]{4,64}$/.test(target)) {
    return 'INVALID_GAME_USER_ID';
  }
  if (gameRequiresServerZone(operator) && !/^\d{1,10}$/.test(serverZoneId?.trim() ?? '')) {
    return 'INVALID_GAME_SERVER_ID';
  }
  if (serverZoneId && !/^[a-zA-Z0-9._-]{1,32}$/.test(serverZoneId.trim())) {
    return 'INVALID_GAME_SERVER_ID';
  }
  return null;
}

export function validatePlnMeterNumber(value: string) {
  const normalized = value.trim();
  return /^\d{9,16}$/.test(normalized);
}
