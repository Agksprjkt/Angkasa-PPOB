import 'server-only';

import { getSystemConfig } from '@/lib/server/system-config';
import {
  defaultOperationalHours,
  formatWibTime,
  isOrderCutoffActive,
  nextOrderCutoffEndAt,
  timezoneLabel,
  type OperationalHoursConfig,
} from '@/lib/operational-hours';

/**
 * Hours fail open: a corrupt or unreadable config must never block orders or
 * freeze scheduled syncs, so the documented defaults are used instead.
 */
export function getOperationalHours(): OperationalHoursConfig {
  try {
    return getSystemConfig().operations;
  } catch (error) {
    console.error(
      '[OPERATIONAL_HOURS_CONFIG_READ_FAILED]',
      error instanceof Error ? error.message : 'Unknown system config error',
    );
    return defaultOperationalHours;
  }
}

/**
 * The rejection body both order endpoints answer with while the nightly cutoff
 * is active, or null when ordering is allowed. Kept here so the two routes
 * cannot drift apart in wording or window.
 */
export function orderCutoffRejection(now = new Date()) {
  const config = getOperationalHours();
  if (!isOrderCutoffActive(now, config)) return null;
  return {
    error: 'ORDER_CUTOFF' as const,
    message: `Pesanan tutup sampai pukul ${formatWibTime(nextOrderCutoffEndAt(now, config), config.timezone)} ${timezoneLabel(config.timezone)}. Silakan coba lagi setelah jam tersebut.`,
  };
}
