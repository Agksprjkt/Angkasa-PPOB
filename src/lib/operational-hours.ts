// Pure window arithmetic for the H2H operating hours. Kept free of imports so
// the server, the browser bundle, the tests, and `node
// --experimental-strip-types` can all load it.

const secondsPerDay = 24 * 60 * 60;

export type HourWindow = {
  enabled: boolean;
  /** Inclusive, 0-23. */
  startHour: number;
  /** Exclusive, 0-23. Equal to `startHour` means an empty window. */
  endHour: number;
};

export type OperationalHoursConfig = {
  syncWindow: HourWindow;
  orderCutoff: HourWindow;
  /** IANA time zone the windows are expressed in. */
  timezone: string;
};

export const defaultOperationalHours: OperationalHoursConfig = {
  // Scheduled provider sync pauses overnight, when vendor sellers are largely
  // unreachable and a "closed" price list would disable products that are only
  // temporarily down. Manual admin sync stays available at any hour.
  syncWindow: { enabled: true, startHour: 5, endHour: 22 },
  // Buyers are told the service is cut off; orders resume when the window ends.
  orderCutoff: { enabled: true, startHour: 23, endHour: 2 },
  timezone: 'Asia/Jakarta',
};

// Time zones offered in the dashboard, with their Indonesian clock labels.
export const timezoneOptions = [
  { value: 'Asia/Jakarta', label: 'WIB (Jakarta)' },
  { value: 'Asia/Makassar', label: 'WITA (Makassar)' },
  { value: 'Asia/Jayapura', label: 'WIT (Jayapura)' },
] as const;

export function timezoneLabel(timezone: string) {
  return timezoneOptions.find((option) => option.value === timezone)?.label.split(' ')[0] ?? 'WIB';
}

function secondsOfDay(now: Date, timezone: string) {
  // Intl does the offset (and any DST) math for us; the fixed UTC+7 constant
  // would be wrong for WITA/WIT or any DST zone.
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return read('hour') * 3600 + read('minute') * 60 + read('second');
}

// A window whose start is after its end wraps past midnight.
function inWindow(now: Date, window: HourWindow, timezone: string) {
  const start = window.startHour * 3600;
  const end = window.endHour * 3600;
  if (start === end) return false;
  const secondOfDay = secondsOfDay(now, timezone);
  if (start < end) return secondOfDay >= start && secondOfDay < end;
  return secondOfDay >= start || secondOfDay < end;
}

// The next time the clock reads `hour`:00 in the configured zone, strictly
// after `now`.
function nextBoundaryAt(now: Date, hour: number, timezone: string) {
  const target = hour * 3600;
  let seconds = target - secondsOfDay(now, timezone);
  if (seconds <= 0) seconds += secondsPerDay;
  // Whole seconds only, so the result lands exactly on the minute.
  return new Date(now.getTime() + seconds * 1000 - now.getUTCMilliseconds());
}

/**
 * A disabled sync window means no restriction, not "never sync": a switched-off
 * window must never silently stop scheduled syncs forever.
 */
export function isSyncAllowed(now: Date, config: OperationalHoursConfig) {
  const window = config.syncWindow;
  if (!window.enabled) return true;
  return inWindow(now, window, config.timezone);
}

/**
 * The reverse of `isSyncAllowed` on purpose: a disabled cutoff means no cutoff.
 */
export function isOrderCutoffActive(now: Date, config: OperationalHoursConfig) {
  const window = config.orderCutoff;
  if (!window.enabled) return false;
  return inWindow(now, window, config.timezone);
}

/** When the sync window next opens, so `nextRunAt` can skip the nightly pause. */
export function nextSyncWindowOpenAt(now: Date, config: OperationalHoursConfig) {
  return nextBoundaryAt(now, config.syncWindow.startHour, config.timezone);
}

/**
 * Moves a schedule landing outside the operating window to the next window
 * opening, so a sync due at 22:30 waits for 05:00 instead of running anyway.
 */
export function clampToSyncWindow(at: Date, config: OperationalHoursConfig) {
  if (isSyncAllowed(at, config)) return at;
  return nextSyncWindowOpenAt(at, config);
}

/** When the cutoff next lifts, so a blocked buyer can be told the resume hour. */
export function nextOrderCutoffEndAt(now: Date, config: OperationalHoursConfig) {
  return nextBoundaryAt(now, config.orderCutoff.endHour, config.timezone);
}

/** `HH:MM` in the configured zone, for notices. */
export function formatWibTime(date: Date, timezone = 'Asia/Jakarta') {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

function parseHour(value: unknown, fallback: number) {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 23) return fallback;
  return parsed;
}

function parseWindow(value: unknown, fallback: HourWindow): HourWindow {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fallback;
  const record = value as Record<string, unknown>;
  const startHour = parseHour(record.startHour, fallback.startHour);
  const endHour = parseHour(record.endHour, fallback.endHour);
  // An unreadable window must not collapse into a full day or an empty one; the
  // default is the only shape that was ever verified.
  if (startHour === endHour) return fallback;
  return {
    enabled: typeof record.enabled === 'boolean' ? record.enabled : fallback.enabled,
    startHour,
    endHour,
  };
}

export function parseOperationalHours(raw: unknown): OperationalHoursConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return defaultOperationalHours;
  }
  const record = raw as Record<string, unknown>;
  const timezone = typeof record.timezone === 'string' && timezoneOptions.some((option) => option.value === record.timezone)
    ? record.timezone
    : defaultOperationalHours.timezone;
  return {
    syncWindow: parseWindow(record.syncWindow, defaultOperationalHours.syncWindow),
    orderCutoff: parseWindow(record.orderCutoff, defaultOperationalHours.orderCutoff),
    timezone,
  };
}
