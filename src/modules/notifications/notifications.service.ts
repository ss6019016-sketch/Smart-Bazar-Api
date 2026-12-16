import type { AdminNotification, NotificationType, Page } from '../../contracts/index.js';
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

/** GET /admin/notifications: newest first, with the total unread count for the bell. */
export async function list(query: NotificationQuery): Promise<Page<AdminNotification> & { unread: number }> {
  await runDailyJobs();
  const where: Prisma.NotificationWhereInput = {
    ...(query.unreadOnly ? { read: false } : {}),
    ...(query.type ? { type: query.type } : {}),
    AND: searchWords(query.search).map((word) => ({
      OR: [{ title: { contains: word, mode: 'insensitive' } }, { message: { contains: word, mode: 'insensitive' } }],
    })),
  };
  const window = pageWindow(query.page, query.pageSize);
  const [total, unread] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { read: false } }),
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

/** POST /admin/notifications/read: marks some or all as read and returns the unread count left. */
export async function markRead(ids: string[] | 'all'): Promise<number> {
  await prisma.notification.updateMany({
    where: ids === 'all' ? { read: false } : { id: { in: ids }, read: false },
    data: { read: true },
  });
  return prisma.notification.count({ where: { read: false } });
}
