import type { ActivityAction, AdminNotification } from '../../contracts/index.js';
import type { Db } from '../../prisma/client.js';

/** Who did something: a staff member, or null for the public site ("Customer"). */
export interface Actor {
  id: string;
  name: string;
}

/** Writes an activity-log entry (pass the transaction client so it commits with the change). */
export async function logActivity(
  db: Db,
  actor: Actor | null,
  action: ActivityAction,
  entity: string,
  entityId: string,
  summary: string,
): Promise<void> {
  await db.activityLog.create({
    data: { userId: actor?.id ?? null, userName: actor?.name ?? 'Customer', action, entity, entityId, summary },
  });
}

/** Raises an admin notification (shown in the bell of every signed-in staff member). */
export async function notify(
  db: Db,
  notification: Omit<AdminNotification, 'id' | 'createdAt' | 'read'>,
): Promise<void> {
  await db.notification.create({ data: notification });
}

/** Next value of a named counter, atomically (receipt numbers, ticket numbers). */
export async function nextCounter(db: Db, key: string): Promise<number> {
  const counter = await db.counter.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return counter.value;
}
