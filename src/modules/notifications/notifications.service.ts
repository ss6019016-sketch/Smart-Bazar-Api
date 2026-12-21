import {
  NOTIFICATION_PERMISSIONS,
  NOTIFICATION_TYPES,
  roleCan,
  type AdminNotification,
  type NotificationType,
  type Page,
  type Role,
} from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../prisma/client.js';
import { clampPage, pageWindow, toPage } from '../../utils/pagination.js';
import { runDailyJobs } from '../system/jobs.js';

export interface NotificationQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  unreadOnly?: boolean;
  type?: NotificationType;
}

const searchWords = (search?: string) => (search ?? '').trim().split(/\s+/).filter(Boolean);

/** The notification types a role may see (NOTIFICATION_PERMISSIONS). */
export function visibleTypes(role: Role): NotificationType[] {
  return NOTIFICATION_TYPES.filter((type) => roleCan(role, NOTIFICATION_PERMISSIONS[type]));
}

/** GET /admin/notifications: newest first, with the unread count for the bell; only the types the role may see. */
export async function list(
  role: Role,
  query: NotificationQuery,
): Promise<Page<AdminNotification> & { unread: number }> {
  await runDailyJobs();
  const types = visibleTypes(role);
  const where: Prisma.NotificationWhereInput = {
    type: { in: query.type ? types.filter((t) => t === query.type) : types },
    ...(query.unreadOnly ? { read: false } : {}),
    AND: searchWords(query.search).map((word) => ({
      OR: [{ title: { contains: word, mode: 'insensitive' } }, { message: { contains: word, mode: 'insensitive' } }],
    })),
  };
  const window = pageWindow(query.page, query.pageSize);
  const [total, unread] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { read: false, type: { in: types } } }),
  ]);
  const page = clampPage(total, window.page, window.pageSize);
  const rows = await prisma.notification.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * window.pageSize,
    take: window.pageSize,
  });
  const items = rows.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }));
  return { ...toPage(items, total, page, window.pageSize), unread };
}

/** POST /admin/notifications/read: marks some or all (of the visible ones) as read; returns the unread count left. */
export async function markRead(role: Role, ids: string[] | 'all'): Promise<number> {
  const type = { in: visibleTypes(role) };
  await prisma.notification.updateMany({
    where: ids === 'all' ? { read: false, type } : { id: { in: ids }, read: false, type },
    data: { read: true },
  });
  return prisma.notification.count({ where: { read: false, type } });
}
