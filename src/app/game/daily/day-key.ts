/**
 * The names of the days. Apart from `daily.ts`, because every mode asks for the day, but few for the
 * battle of the day.
 */

/** Today's day key, UTC — 'YYYY-MM-DD'. */
export function dailyKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Whether a saved value is a day that exists: '2027-13-45' looks like one, but no clock can count with it. */
export function isDayKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  // Some engines turn 30 February into 2 March.
  return !Number.isNaN(time) && dailyKey(new Date(time)) === value;
}

/** The day key immediately before `key`. */
export function previousKey(key: string): string {
  const d = new Date(key + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return dailyKey(d);
}
