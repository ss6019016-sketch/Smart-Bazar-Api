import { logger } from '../../config/logger.js';
import { remainingOf } from '../../domain/rules.js';
import { prisma } from '../../prisma/client.js';
import { addDays, endOfDayExclusive, fromDateKey, todayKey, toDateKey } from '../../utils/dates.js';
import { formatRs } from '../../utils/text.js';
import { ensureInstallmentStatuses } from '../finance/installment-status.js';
import { notify } from './audit.js';
import { purgeExpiredRateLimits } from '../../middlewares/rate-limit-store.js';

let checkedFor = '';

/**
 * Once a day: refresh installment statuses, then remind staff about overdue installments and
 * orders still waiting for a verification call. The JobRun row makes this run once per day even
 * with several API instances (the update only succeeds for the first instance of the day).
 */
export async function runDailyJobs(): Promise<void> {
  const today = todayKey();
  if (checkedFor === today) return;
  await ensureInstallmentStatuses();

  const claimed = await prisma.$transaction(async (tx) => {
    await tx.jobRun.upsert({ where: { name: 'daily' }, create: { name: 'daily', lastRun: '' }, update: {} });
    const { count } = await tx.jobRun.updateMany({
      where: { name: 'daily', lastRun: { not: today } },
      data: { lastRun: today },
    });
    if (count === 0) return false;

    const overdue = await tx.installment.findMany({
      where: { status: 'OVERDUE' },
      select: { amount: true, lateFee: true, paidAmount: true },
    });
    if (overdue.length) {
      await notify(tx, {
        type: 'OVERDUE',
        title: `${overdue.length} installments are overdue`,
        message: `${formatRs(overdue.reduce((total, i) => total + remainingOf(i), 0))} is waiting to be recovered.`,
        link: '/admin/recovery',
      });
    }
    const yesterday = toDateKey(addDays(fromDateKey(today), -1));
    const waiting = await tx.order.count({
      where: { status: 'PLACED', createdAt: { lt: endOfDayExclusive(yesterday) } },
    });
    if (waiting) {
      await notify(tx, {
        type: 'VERIFICATION_DUE',
        title: `${waiting} orders are waiting for a verification call`,
        message: 'These orders were placed more than a day ago and nobody has called yet.',
        link: '/admin/orders?status=PLACED',
      });
    }
    return true;
  });
  checkedFor = today;
  if (claimed) {
    const purged = await purgeExpiredRateLimits();
    logger.info({ day: today, purgedRateLimits: purged }, 'Daily jobs ran');
  }
}

/** Forget the cached day (tests and the demo reset). */
export function resetDailyJobsCache(): void {
  checkedFor = '';
}

/** Runs the daily jobs every 15 minutes (they do nothing until the date changes). */
export function startScheduler(): () => void {
  const tick = () => runDailyJobs().catch((error: unknown) => logger.error({ err: error }, 'Daily jobs failed'));
  const first = setTimeout(tick, 5_000);
  const timer = setInterval(tick, 15 * 60_000);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
