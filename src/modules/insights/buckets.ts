import type { ChartData, DateRange } from '../../contracts/index.js';
import { addDays, addMonths, dateKeyOf, daysBetween, formatDate, fromDateKey, toDateKey } from '../../utils/dates.js';

/** The period of the same length just before `range`. */
export function previousRange(range: DateRange): DateRange {
  const length = daysBetween(range.from, range.to) + 1;
  const to = addDays(fromDateKey(range.from), -1);
  return { from: toDateKey(addDays(to, -(length - 1))), to: toDateKey(to) };
}

/** Sums values per key, biggest first, keeping the top `limit`. */
export function groupChart(entries: { key: string; value: number }[], label: string, limit = 12): ChartData {
  const totals = new Map<string, number>();
  for (const { key, value } of entries) {
    totals.set(key, (totals.get(key) ?? 0) + value);
  }
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  return { labels: sorted.map(([key]) => key), series: [{ label, data: sorted.map(([, value]) => value) }] };
}

export interface Buckets {
  keys: string[];
  labels: string[];
  keyOf(iso: string): string;
  count(dates: string[]): number[];
}

/** Daily buckets up to 62 days, weekly up to 26 weeks, monthly beyond (same as the frontend mock). */
export function bucketsFor(range: DateRange): Buckets {
  const days = daysBetween(range.from, range.to) + 1;
  const start = fromDateKey(range.from);
  let keys: string[];
  let labels: string[];
  let keyOf: (iso: string) => string;

  if (days <= 62) {
    keys = Array.from({ length: days }, (_, i) => toDateKey(addDays(start, i)));
    labels = keys.map((k) => formatDate(k).replace(/ \d{4}$/, ''));
    keyOf = (iso) => dateKeyOf(iso);
  } else if (days <= 182) {
    const weeks = Math.ceil(days / 7);
    const weekKeys = Array.from({ length: weeks }, (_, i) => toDateKey(addDays(start, i * 7)));
    keys = weekKeys;
    labels = weekKeys.map((k) => `Wk of ${formatDate(k).replace(/ \d{4}$/, '')}`);
    keyOf = (iso) =>
      weekKeys[Math.min(weekKeys.length - 1, Math.floor(daysBetween(range.from, dateKeyOf(iso)) / 7))] ?? '';
  } else {
    const months: string[] = [];
    for (let m = fromDateKey(`${range.from.slice(0, 7)}-01`); toDateKey(m) <= range.to; m = addMonths(m, 1)) {
      months.push(toDateKey(m).slice(0, 7));
    }
    keys = months;
    labels = months.map((m) => formatDate(`${m}-01`).replace(/^\d+ /, ''));
    keyOf = (iso) => dateKeyOf(iso).slice(0, 7);
  }

  return {
    keys,
    labels,
    keyOf,
    count(dates: string[]): number[] {
      const counts = new Map<string, number>();
      for (const date of dates) {
        const key = dateKeyOf(date);
        if (key >= range.from && key <= range.to) {
          counts.set(keyOf(date), (counts.get(keyOf(date)) ?? 0) + 1);
        }
      }
      return keys.map((k) => counts.get(k) ?? 0);
    },
  };
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export const sum = <T>(items: readonly T[], pick: (item: T) => number): number =>
  items.reduce((total, item) => total + pick(item), 0);
