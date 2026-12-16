/** Date helpers. Calendar dates are "YYYY-MM-DD" strings in local time; moments are ISO strings. */

const pad = (n: number): string => String(n).padStart(2, '0');

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayKey(): string {
  return toDateKey(new Date());
}

/** Parses "YYYY-MM-DD" as a local date (midnight). */
export function fromDateKey(key: string): Date {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Adds months, clamping to the last day of the month (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth() + months, 1, date.getHours(), date.getMinutes());
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(date.getDate(), lastDay));
  return next;
}

/** Whole days from `a` to `b` (calendar days, ignores time of day). */
export function daysBetween(a: string, b: string): number {
  return Math.round((fromDateKey(b).getTime() - fromDateKey(a).getTime()) / 86_400_000);
}

/** The local calendar date of an ISO moment. */
export function dateKeyOf(iso: string): string {
  return iso.length === 10 ? iso : toDateKey(new Date(iso));
}

export function inRange(iso: string, from: string, to: string): boolean {
  const key = dateKeyOf(iso);
  return key >= from && key <= to;
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** "15 Dec 2026" */
export function formatDate(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  return DATE_FORMAT.format(value.length === 10 ? fromDateKey(value) : new Date(value));
}

/** "15 Dec 2026, 3:45 pm" */
export function formatDateTime(value: string | null | undefined): string {
  return value ? DATE_TIME_FORMAT.format(new Date(value)) : '';
}

/** "5 min ago", "3 h ago", "2 days ago" */
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) {
    return 'just now';
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} h ago`;
  }
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** ISO date-time -> value for <input type="datetime-local"> (local time, minutes). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** <input type="datetime-local"> value -> ISO date-time ('' -> null). */
export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

// ---------------------------------------------------------------- database helpers (server only)

/** "YYYY-MM-DD" -> the Date Prisma stores in a @db.Date column. */
export function toDbDate(key: string): Date {
  return new Date(`${key.slice(0, 10)}T00:00:00.000Z`);
}

/** A @db.Date value -> "YYYY-MM-DD". */
export function fromDbDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** Start of the local calendar day `key` as a moment (for timestamptz range filters). */
export function startOfDay(key: string): Date {
  return fromDateKey(key);
}

/** Start of the local day after `key` (exclusive upper bound of a date filter). */
export function endOfDayExclusive(key: string): Date {
  return addDays(fromDateKey(key), 1);
}
