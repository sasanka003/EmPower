const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 hours ago" / "in 2 days". Relative times avoid server/browser time-zone mismatches. */
export function formatRelative(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return RELATIVE.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

/**
 * The follow-up engine schedules in Asia/Colombo, so absolute times are shown
 * in that zone everywhere. A fixed zone also renders identically on the server
 * and in the browser (no hydration mismatch).
 */
export const BUSINESS_TIME_ZONE = "Asia/Colombo";

const TIMESTAMP = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: BUSINESS_TIME_ZONE });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: BUSINESS_TIME_ZONE });
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: BUSINESS_TIME_ZONE });
const DATE_ONLY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE });

/** Full timestamp for title attributes, e.g. "19 Oct 2026, 14:05". */
export function formatTimestamp(iso: string): string {
  return TIMESTAMP.format(new Date(iso));
}

/** "14:05" */
export function formatTime(iso: string): string {
  return TIME.format(new Date(iso));
}

/** "YYYY-MM-DD" of an instant in the business time zone. */
export function businessDay(date: Date | string | number): string {
  return DAY_KEY.format(new Date(date));
}

/** "Today 10:00", "Tomorrow 18:00", "Yesterday 09:30" or "Mon 3 Nov 10:00". */
export function formatDue(iso: string, now = Date.now()): string {
  const day = businessDay(iso);
  const today = businessDay(now);
  const offset = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  const prefix = offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : offset === -1 ? "Yesterday" : DAY_MONTH.format(new Date(iso));
  return `${prefix} ${formatTime(iso)}`;
}

/** "YYYY-MM-DD" (a date column) → "Mon, 3 Nov 2026". */
export function formatDate(date: string | null | undefined): string {
  if (!date) return "—";
  return DATE_ONLY.format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
}

/** Start of a business day as an ISO instant, `offset` days from today. Colombo has no DST (UTC+05:30). */
export function businessDayStart(offset = 0, now = Date.now()): string {
  const day = businessDay(now);
  const start = new Date(`${day}T00:00:00+05:30`);
  start.setUTCDate(start.getUTCDate() + offset);
  return start.toISOString();
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? `${m}m ${s}s` : `${s}s`;
}
