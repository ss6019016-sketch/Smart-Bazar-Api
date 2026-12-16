import { prisma, type Db } from '../../prisma/client.js';
import { todayKey, toDbDate } from '../../utils/dates.js';

let refreshedFor = '';

/**
 * Installment statuses depend on the date (UPCOMING -> DUE -> OVERDUE), so the stored status is
 * brought up to date once per day before any query filters by it. Cheap after the first call.
 */
export async function ensureInstallmentStatuses(db: Db = prisma): Promise<void> {
  const today = todayKey();
  if (refreshedFor === today) return;
  await refreshInstallmentStatuses(db, today);
  refreshedFor = today;
}

export async function refreshInstallmentStatuses(db: Db, today = todayKey()): Promise<number> {
  const day = toDbDate(today);
  return db.$executeRaw`
    UPDATE "Installment" SET "status" = s.next, "updatedAt" = now()
    FROM (
      SELECT "id", (CASE
        WHEN "paidAmount" >= "amount" + "lateFee" THEN 'PAID'
        WHEN "dueDate" < ${day}::date THEN 'OVERDUE'
        WHEN "paidAmount" > 0 THEN 'PARTIAL'
        WHEN "dueDate" = ${day}::date THEN 'DUE'
        ELSE 'UPCOMING' END)::"InstallmentStatus" AS next
      FROM "Installment"
    ) AS s
    WHERE s."id" = "Installment"."id" AND "Installment"."status" <> s.next`;
}

/** Forget the cached day (tests and the demo reset). */
export function resetInstallmentStatusCache(): void {
  refreshedFor = '';
}
