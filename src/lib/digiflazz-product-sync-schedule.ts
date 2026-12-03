export const productSyncIntervals = ['30m', '1d', '7d', '14d', '30d'] as const;
export type ProductSyncInterval = (typeof productSyncIntervals)[number];
export type ProductSyncIntervalSource = 'environment' | 'dashboard' | 'unset';

export function parseProductSyncInterval(value: string | undefined) {
  if (!value) return null;
  if ((productSyncIntervals as readonly string[]).includes(value)) {
    return value as ProductSyncInterval;
  }
  const legacyDayInterval = Number(value);
  if (
    Number.isSafeInteger(legacyDayInterval) &&
    [1, 7, 14, 30].includes(legacyDayInterval)
  ) {
    return `${legacyDayInterval}d` as ProductSyncInterval;
  }
  return null;
}

export function resolveProductSyncInterval(options: {
  currentValue: string | undefined;
  currentSource: ProductSyncIntervalSource;
  legacyValue: string | undefined;
  legacySource: ProductSyncIntervalSource;
  defaultValue: ProductSyncInterval;
}) {
  const preferred = options.currentSource === 'environment'
    ? { value: options.currentValue, source: options.currentSource }
    : options.legacySource === 'environment'
      ? { value: options.legacyValue, source: options.legacySource }
      : options.currentSource === 'dashboard'
        ? { value: options.currentValue, source: options.currentSource }
        : options.legacySource === 'dashboard'
          ? { value: options.legacyValue, source: options.legacySource }
          : { value: options.defaultValue, source: 'unset' as const };
  const interval = parseProductSyncInterval(preferred.value);
  if (!interval) return null;
  return {
    interval,
    intervalSource: preferred.source,
    intervalEditable:
      options.currentSource !== 'environment' &&
      options.legacySource !== 'environment',
  };
}

export function productSyncIntervalLabel(interval: ProductSyncInterval) {
  return interval === '30m' ? '30 menit' : `${Number.parseInt(interval, 10)} hari`;
}

export function isDigiflazzProductSyncDue(
  enabled: boolean,
  nextRunAt: string | null,
  now: Date,
) {
  if (!enabled) return false;
  if (!nextRunAt) return true;
  const nextRunTime = Date.parse(nextRunAt);
  return !Number.isFinite(nextRunTime) || nextRunTime <= now.getTime();
}

export function getNextDigiflazzProductSyncAt(
  from: Date,
  interval: ProductSyncInterval,
) {
  const intervalMs = interval === '30m'
    ? 30 * 60 * 1000
    : Number.parseInt(interval, 10) * 24 * 60 * 60 * 1000;
  return new Date(from.getTime() + intervalMs);
}
