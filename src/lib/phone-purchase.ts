import { detectMobileOperator, normalizeMobileNumber } from './phone.ts';
import { resolveProviderName, sameProviderName } from './provider-alias.ts';

export function validatePurchasePhone(value: unknown) {
  if (typeof value !== 'string' || value.length > 32 || !/^\+?[\d\s()-]+$/.test(value.trim())) return null;
  const number = normalizeMobileNumber(value);
  return number && /^08\d{7,12}$/.test(number)
    ? { number, operator: detectMobileOperator(number) }
    : null;
}

type ProviderProduct = {
  category: string;
  status: string;
  productKind?: string;
  customCategoryId?: string | null;
  operator: string;
  providerAlias?: string | null;
  storefrontGroup?: string | null;
};

export function phoneProviders(products: readonly ProviderProduct[], category: string, operator?: string | null) {
  const names = products.filter((product) =>
    product.category === category && product.status === 'active' &&
    product.productKind !== 'postpaid' && !product.customCategoryId &&
    (!operator || [product.operator, product.providerAlias, product.storefrontGroup]
      .some((name) => name && sameProviderName(name, operator))),
  ).map((product) => resolveProviderName(product.operator, product.providerAlias, product.storefrontGroup));
  return names.filter((name, index) => names.findIndex((other) => sameProviderName(name, other)) === index)
    .sort((a, b) => a.localeCompare(b, 'id'));
}

export const PHONE_PURCHASE_KEY = 'ppob:phone-purchase';

export function readPurchasePhone(raw: string | null, category: string, provider: string, now = Date.now()) {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!value || value.category !== category || typeof value.provider !== 'string' ||
      !sameProviderName(value.provider, provider) || typeof value.createdAt !== 'number' ||
      now - value.createdAt > 30 * 60 * 1000 || value.createdAt > now) return '';
    return validatePurchasePhone(value.number)?.number ?? '';
  } catch {
    return '';
  }
}
