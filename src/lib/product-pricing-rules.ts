export type VariantPricingRule = {
  variant: string;
  pricingType: 'fixed' | 'percent';
  pricingValue: number;
  memberPricingType: 'fixed' | 'percent';
  memberPricingValue: number;
};

export type PricingRuleFallback = {
  pricingType: 'fixed' | 'percent';
  pricingValue: number;
  memberPricingType: 'fixed' | 'percent';
  memberPricingValue: number;
};

export function parseVariantPricingRules(value: unknown): VariantPricingRule[] {
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is VariantPricingRule => {
      if (!item || typeof item !== 'object') return false;
      const rule = item as Record<string, unknown>;
      return typeof rule.variant === 'string' &&
        rule.variant.trim().length > 0 &&
        (rule.pricingType === 'fixed' || rule.pricingType === 'percent') &&
        Number.isSafeInteger(rule.pricingValue) &&
        Number(rule.pricingValue) >= 0 &&
        (rule.memberPricingType === 'fixed' || rule.memberPricingType === 'percent') &&
        Number.isSafeInteger(rule.memberPricingValue) &&
        Number(rule.memberPricingValue) >= 0;
    }).map((rule) => ({
      variant: rule.variant.trim(),
      pricingType: rule.pricingType,
      pricingValue: rule.pricingValue,
      memberPricingType: rule.memberPricingType,
      memberPricingValue: rule.memberPricingValue,
    }));
  } catch {
    return [];
  }
}

export function resolveVariantPricingRule(
  rules: readonly VariantPricingRule[],
  variant: string | null | undefined,
): VariantPricingRule | null {
  const normalized = variant?.trim().toLocaleLowerCase('id-ID');
  if (!normalized) return null;
  return rules.find((rule) =>
    rule.variant.trim().toLocaleLowerCase('id-ID') === normalized,
  ) ?? null;
}

export function calculateMarkup(
  basePrice: number,
  rule: Pick<PricingRuleFallback, 'pricingType' | 'pricingValue'>,
) {
  return rule.pricingType === 'percent'
    ? Math.round(basePrice * rule.pricingValue / 100)
    : rule.pricingValue;
}

export function resolvePricingValues(
  basePrice: number,
  variant: string | null | undefined,
  rules: readonly VariantPricingRule[],
  fallback: PricingRuleFallback,
) {
  const rule = resolveVariantPricingRule(rules, variant);
  const publicRule = rule ?? fallback;
  const memberRule = rule ?? fallback;
  return {
    sellPriceUser: basePrice + calculateMarkup(basePrice, {
      pricingType: publicRule.pricingType,
      pricingValue: publicRule.pricingValue,
    }),
    sellPriceAgent: basePrice + calculateMarkup(basePrice, {
      pricingType: memberRule.memberPricingType,
      pricingValue: memberRule.memberPricingValue,
    }),
  };
}
