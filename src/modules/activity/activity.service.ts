import type { ActivityAction, ActivityEntry, Page } from '../../contracts/index.js';
import type { ActivityLog, Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../prisma/client.js';
import { endOfDayExclusive, startOfDay } from '../../utils/dates.js';
import { clampPage, pageWindow, toPage } from '../../utils/pagination.js';

export interface ActivityQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  userId?: string;
  action?: ActivityAction;
  from?: string;
  to?: string;
}

export function toActivityEntry(row: ActivityLog): ActivityEntry {
  return {
    id: row.id,
    at: row.at.toISOString(),
    userId: row.userId ?? '',
    userName: row.userName,
    action: row.action,
    entity: row.entity,
    entityId: row.entityId,
    summary: row.summary,
  };
}

function whereOf(query: ActivityQuery): Prisma.ActivityLogWhereInput {
  const words = (query.search ?? '').trim().split(/\s+/).filter(Boolean);
  return {
    ...(query.userId ? { userId: query.userId } : {}),
    ...(query.action ? { action: query.action } : {}),
    at: {
      ...(query.from ? { gte: startOfDay(query.from) } : {}),
      ...(query.to ? { lt: endOfDayExclusive(query.to) } : {}),
    },
    AND: words.map((word) => ({
      OR: [
        { summary: { contains: word, mode: 'insensitive' } },
        { userName: { contains: word, mode: 'insensitive' } },
        { entityId: { contains: word, mode: 'insensitive' } },
      ],
    })),
  };
}

export async function list(query: ActivityQuery): Promise<Page<ActivityEntry>> {
  const where = whereOf(query);
  const window = pageWindow(query.page, query.pageSize);
  const total = await prisma.activityLog.count({ where });
  const page = clampPage(total, window.page, window.pageSize);
  const rows = await prisma.activityLog.findMany({
    where,
    orderBy: { at: 'desc' },
    skip: (page - 1) * window.pageSize,
    take: window.pageSize,
  });
  return toPage(rows.map(toActivityEntry), total, page, window.pageSize);
}

/** Every matching entry (capped at 20,000 rows) for CSV / Excel export. */
export async function exportAll(query: ActivityQuery): Promise<ActivityEntry[]> {
  const rows = await prisma.activityLog.findMany({ where: whereOf(query), orderBy: { at: 'desc' }, take: 20_000 });
  return rows.map(toActivityEntry);
}

/** The latest entries (dashboard widget). */
export async function latest(limit: number): Promise<ActivityEntry[]> {
  const rows = await prisma.activityLog.findMany({ orderBy: { at: 'desc' }, take: limit });
  return rows.map(toActivityEntry);
}
