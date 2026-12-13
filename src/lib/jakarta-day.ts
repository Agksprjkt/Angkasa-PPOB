export function getJakartaDayStart(now: Date, timezone = 'Asia/Jakarta') {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: 'year' | 'month' | 'day') =>
    Number(parts.find((part) => part.type === type)?.value);
  const year = get('year');
  const month = get('month');
  const day = get('day');
  if (!year || !month || !day) throw new Error('Unable to determine calendar date');

  // Find UTC instant corresponding to local midnight; iterate for DST offsets.
  const localMidnight = Date.UTC(year, month - 1, day);
  let start = localMidnight;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(start));
    const value = (type: string) => Number(formatted.find((part) => part.type === type)?.value);
    const represented = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
    start += localMidnight - represented;
  }
  return new Date(start);
}
