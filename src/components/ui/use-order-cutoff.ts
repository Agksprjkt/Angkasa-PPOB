'use client';

import { useEffect, useState } from 'react';
import {
  defaultOperationalHours,
  formatWibTime,
  isOrderCutoffActive,
  nextOrderCutoffEndAt,
  parseOperationalHours,
  timezoneLabel,
  type OperationalHoursConfig,
} from '@/lib/operational-hours';

export type OrderCutoffState = {
  /** True while the nightly cutoff blocks new orders. */
  active: boolean;
  /** `HH:MM` in the configured zone when ordering resumes. */
  resumeAt: string;
  /** Display abbreviation for the configured time zone. */
  timezoneLabel: string;
  /** The configured window, so callers can explain it without refetching. */
  config: OperationalHoursConfig;
};

/**
 * Reads the hours published by `/api/store-settings` and re-checks the clock
 * locally. The server recomputes the same condition on every order request, so
 * this only drives the notice and a disabled button; it is never the gate.
 */
export function useOrderCutoff(enabled = true): OrderCutoffState {
  const [config, setConfig] = useState<OperationalHoursConfig>(defaultOperationalHours);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void fetch('/api/store-settings', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null;
        const body = await response.json() as { operationalHours?: unknown };
        return body.operationalHours ?? null;
      })
      .then((raw) => {
        if (!active || raw === null) return;
        setConfig(parseOperationalHours(raw));
      })
      .catch(() => {
        // A failed read keeps the defaults: the notice is advisory, and the
        // server still enforces the real window.
      });
    return () => { active = false; };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    // Half a minute is enough to notice a window boundary; the button state does
    // not need second-level precision.
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, [enabled]);

  return {
    active: isOrderCutoffActive(now, config),
    resumeAt: formatWibTime(nextOrderCutoffEndAt(now, config), config.timezone),
    timezoneLabel: timezoneLabel(config.timezone),
    config,
  };
}
