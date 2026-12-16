import type { StaffUser } from '../../contracts/index.js';
import type { User } from '../../generated/prisma/client.js';
import { OPEN_STATUSES } from '../../domain/rules.js';
import type { Db } from '../../prisma/client.js';

export const staffSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  avatar: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

export type StaffRow = Pick<User, keyof typeof staffSelect>;

export function toStaffUser(row: StaffRow, assignedOrders: number): StaffUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    isActive: row.isActive,
    avatar: row.avatar,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    assignedOrders,
  };
}

/** Open orders assigned to each staff member. */
export async function assignedCounts(db: Db, ids?: string[]): Promise<Map<string, number>> {
  const groups = await db.order.groupBy({
    by: ['assignedToId'],
    where: { status: { in: [...OPEN_STATUSES] }, assignedToId: ids ? { in: ids } : { not: null } },
    _count: { _all: true },
  });
  return new Map(groups.map((g) => [g.assignedToId ?? '', g._count._all]));
}

export async function loadStaffUser(db: Db, id: string): Promise<StaffUser | null> {
  const row = await db.user.findUnique({ where: { id }, select: staffSelect });
  if (!row) return null;
  const counts = await assignedCounts(db, [id]);
  return toStaffUser(row, counts.get(id) ?? 0);
}
