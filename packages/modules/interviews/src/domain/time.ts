/** Wall-clock time in a time zone ↔ UTC, without a date library. */

function offsetMinutes(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - utcMs) / 60_000);
}

/**
 * The instant at which it is `date` (YYYY-MM-DD) `time` (HH:MM) in `timeZone`.
 * For a time skipped by a daylight-saving change, the result is the hour after.
 */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes settle the offset across a DST boundary.
  let utc = wall - offsetMinutes(wall, timeZone) * 60_000;
  utc = wall - offsetMinutes(utc, timeZone) * 60_000;
  return new Date(utc);
}

/** e.g. "Tue 9 Dec 2026, 14:30–15:15" in the organization's zone and locale, 24-hour. */
export function formatSlot(startIso: string, endIso: string, org: { locale: string; timeZone: string }): string {
  const day = new Intl.DateTimeFormat(org.locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: org.timeZone });
  const time = new Intl.DateTimeFormat(org.locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: org.timeZone });
  return `${day.format(new Date(startIso))}, ${time.format(new Date(startIso))}–${time.format(new Date(endIso))}`;
}
