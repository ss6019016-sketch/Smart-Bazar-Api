import type { PaymentMethod } from '../../contracts/index.js';
import { buildScheduleRows, installmentStatus } from '../../domain/rules.js';
import type { Tx } from '../../prisma/client.js';
import { addMonths, fromDateKey, todayKey, toDateKey, toDbDate } from '../../utils/dates.js';
import { fail } from '../../utils/http-error.js';
import { type Actor, nextCounter } from '../system/audit.js';

/** RCP-YYMMDD-NNNN: a per-day sequence (atomic counter). */
export async function nextReceiptNo(tx: Tx, date: string): Promise<string> {
  const stamp = date.slice(2).replace(/-/g, '');
  const number = await nextCounter(tx, `receipt:${stamp}`);
  return `RCP-${stamp}-${String(number).padStart(4, '0')}`;
}

export async function assertReceiptFree(tx: Tx, receiptNo: string): Promise<void> {
  if (await tx.payment.findUnique({ where: { receiptNo }, select: { id: true } })) {
    fail(409, `Receipt number ${receiptNo} is already used by another payment.`);
  }
}

/** The active recovery officer with the fewest installments assigned (round-robin by load). */
async function leastLoadedOfficer(tx: Tx): Promise<string | null> {
  const officers = await tx.user.findMany({
    where: { role: 'RECOVERY_OFFICER', isActive: true },
    select: { id: true },
  });
  if (!officers.length) return null;
  const loads = await tx.installment.groupBy({
    by: ['assignedToId'],
    where: { assignedToId: { in: officers.map((o) => o.id) } },
    _count: { _all: true },
  });
  const load = (id: string) => loads.find((l) => l.assignedToId === id)?._count._all ?? 0;
  return [...officers].sort((a, b) => load(a.id) - load(b.id))[0]?.id ?? null;
}

/**
 * Creates the installment schedule of an approved order (replacing any unpaid schedule), with due
 * dates monthly from `baseDate`. Runs inside the caller's transaction.
 */
export async function createSchedule(
  tx: Tx,
  order: { id: string; customerId: string; items: { quantity: number; tenureMonths: number; monthly: number }[] },
  baseDate: string,
): Promise<void> {
  const officer = await leastLoadedOfficer(tx);
  const today = todayKey();
  await tx.installment.deleteMany({ where: { orderId: order.id, paidAmount: 0 } });
  const rows = buildScheduleRows(
    order.items.map((item) => ({
      quantity: item.quantity,
      plan: { tenureMonths: item.tenureMonths, monthly: item.monthly },
    })),
    baseDate,
  );
  await tx.installment.createMany({
    data: rows.map((row) => ({
      orderId: order.id,
      customerId: order.customerId,
      number: row.number,
      totalCount: row.totalCount,
      dueDate: toDbDate(row.dueDate),
      amount: row.amount,
      status: installmentStatus({ amount: row.amount, lateFee: 0, paidAmount: 0, dueDate: row.dueDate }, today),
      assignedToId: officer,
    })),
    skipDuplicates: true,
  });
}

/** On delivery the unpaid installments restart from the delivery date (n months after it). */
export async function rebaseSchedule(tx: Tx, orderId: string, deliveryDate: string): Promise<void> {
  const base = fromDateKey(deliveryDate);
  const today = todayKey();
  const unpaid = await tx.installment.findMany({ where: { orderId, paidAmount: 0 } });
  for (const installment of unpaid) {
    const dueDate = toDateKey(addMonths(base, installment.number));
    await tx.installment.update({
      where: { id: installment.id },
      data: {
        dueDate: toDbDate(dueDate),
        status: installmentStatus(
          { amount: installment.amount, lateFee: installment.lateFee, paidAmount: 0, dueDate },
          today,
        ),
      },
    });
  }
}

/** Cancelled or returned: installments nobody has paid anything on are removed. */
export async function removeUnpaid(tx: Tx, orderId: string): Promise<void> {
  await tx.installment.deleteMany({ where: { orderId, paidAmount: 0 } });
}

/** Records the advance + delivery charge collected by the rider on delivery. */
export async function recordAdvance(
  tx: Tx,
  order: { id: string; customerId: string; advance: number; deliveryCharge: number },
  method: PaymentMethod,
  receiptNo: string,
  actor: Actor,
): Promise<void> {
  const amount = order.advance + order.deliveryCharge;
  if (amount <= 0) return;
  const date = todayKey();
  const number = receiptNo.trim() || (await nextReceiptNo(tx, date));
  await assertReceiptFree(tx, number);
  await tx.payment.create({
    data: {
      orderId: order.id,
      customerId: order.customerId,
      kind: 'ADVANCE',
      amount,
      method,
      date: toDbDate(date),
      receiptNo: number,
      note: 'Advance collected on delivery',
      recordedById: actor.id,
      recordedByName: actor.name,
    },
  });
}
