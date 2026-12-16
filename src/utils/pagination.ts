import type { Page } from '../contracts/index.js';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 500;

/** Page size and page number as sent by the client, clamped to sane values. */
export function pageWindow(page: number | undefined, pageSize: number | undefined, fallbackSize = DEFAULT_PAGE_SIZE) {
  const size = Math.min(Math.max(1, Math.floor(pageSize ?? fallbackSize) || fallbackSize), MAX_PAGE_SIZE);
  const number = Math.max(1, Math.floor(page ?? 1) || 1);
  return { page: number, pageSize: size, skip: (number - 1) * size, take: size };
}

/**
 * Builds the list response every paginated endpoint returns:
 * `{ items, total, page, pageSize, totalPages }` (the frontend's `Page<T>`).
 * A page past the end is clamped to the last page, like the mock backend.
 */
export function toPage<T>(items: T[], total: number, page: number, pageSize: number): Page<T> {
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Clamps the page to the last one when it is past the end (call before querying). */
export function clampPage(total: number, page: number, pageSize: number): number {
  return Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
}

/** Sorts and pages an in-memory list (for computed lists such as customer summaries). */
export function paginateInMemory<T>(
  items: T[],
  page: number,
  pageSize: number,
  compare?: (a: T, b: T) => number,
): Page<T> {
  const sorted = compare ? [...items].sort(compare) : items;
  const current = clampPage(sorted.length, page, pageSize);
  return toPage(sorted.slice((current - 1) * pageSize, current * pageSize), sorted.length, current, pageSize);
}

/** Null-last comparison of two sortable values. */
export function compareValues(
  a: string | number | boolean | null | undefined,
  b: string | number | boolean | null | undefined,
): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}
