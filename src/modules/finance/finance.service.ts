import {
  PAYMENT_METHODS,
  lateFeeDue,
  type FinanceSummary,
  type FollowUpInput,
  type Installment,
  type InstallmentListQuery,
  type Ledger,
  type Page,
  type Payment,
  type RecordPaymentRequest,
} from '../../contracts/index.js';
import { installmentStatus, remainingOf } from '../../domain/rules.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction } from '../../prisma/client.js';
import { addDays, addMonths, fromDateKey, fromDbDate, todayKey, toDateKey, toDbDate } from '../../utils/dates.js';
import { fail } from '../../utils/http-error.js';
import { clampPage, pageWindow, toPage } from '../../utils/pagination.js';
import { formatRs } from '../../utils/text.js';
import { getSettings } from '../settings/settings.service.js';
import { logActivity, notify } from '../system/audit.js';
import { installmentInclude, paymentInclude, toInstallment, toPayment } from './finance.mapper.js';
import { ensureInstallmentStatuses } from './installment-status.js';
import { refundInclude, toRefund } from './refunds.service.js';
import { assertReceiptFree, nextReceiptNo } from './schedule.js';

// ================================================================ installments

function listWhere(query: InstallmentListQuery, today: string): Prisma.InstallmentWhereInput {
  const words = (query.search ?? '').trim().split(/\s+/).filter(Boolean);
  const day = toDbDate(today);
  const view: Prisma.InstallmentWhereInput =
    query.view === 'DUE_TODAY'
      ? { dueDate: day, status: { not: 'PAID' } }
      : query.view === 'THIS_WEEK'
        ? { dueDate: { gte: day, lte: toDbDate(toDateKey(addDays(fromDateKey(today), 7))) }, status: { not: 'PAID' } }
        : query.view
          ? { status: query.view }
          : {};
  return {
    ...view,
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.assignedTo ? { assignedToId: query.assignedTo } : {}),
    AND: words.map((word) => ({
      OR: [
        { order: { orderNumber: { contains: word, mode: 'insensitive' } } },
        { order: { customerCity: { contains: word, mode: 'insensitive' } } },
        { customer: { fullName: { contains: word, mode: 'insensitive' } } },
        { customer: { phone: { contains: word } } },
      ],
    })),
  };
}

const flip = (dir: 'asc' | 'desc') => (dir === 'asc' ? 'desc' : 'asc');

const SORTS: Record<string, (dir: 'asc' | 'desc') => Prisma.InstallmentOrderByWithRelationInput> = {
  customerName: (dir) => ({ customer: { fullName: dir } }),
  orderNumber: (dir) => ({ order: { orderNumber: dir } }),
  dueDate: (dir) => ({ dueDate: dir }),
  amount: (dir) => ({ amount: dir }),
  // More days late = older due date.
  daysLate: (dir) => ({ dueDate: flip(dir) }),
  promiseToPay: (dir) => ({ promiseToPay: { sort: dir, nulls: 'last' } }),
  status: (dir) => ({ status: dir }),
};

export async function listInstallments(query: InstallmentListQuery): Promise<Page<Installment>> {
  await ensureInstallmentStatuses();
  const today = todayKey();
  const where = listWhere(query, today);
  const fallback =
    query.view === 'OVERDUE' ? { field: 'daysLate', dir: 'desc' as const } : { field: 'dueDate', dir: 'asc' as const };
  const sort = query.sort && SORTS[query.sort.field] ? query.sort : fallback;
  const window = pageWindow(query.page, query.pageSize);
  const total = await prisma.installment.count({ where });
  const page = clampPage(total, window.page, window.pageSize);
  const rows = await prisma.installment.findMany({
    where,
    include: installmentInclude,
    orderBy: [SORTS[sort.field]!(sort.dir), { number: 'asc' }, { id: 'asc' }],
    skip: (page - 1) * window.pageSize,
    take: window.pageSize,
  });
  return toPage(
    rows.map((row) => toInstallment(row, today)),
    total,
    page,
    window.pageSize,
  );
}

/** Recovery queue: every overdue installment, most days late first. */
export function recovery(query: InstallmentListQuery): Promise<Page<Installment>> {
  return listInstallments({ ...query, view: 'OVERDUE', sort: query.sort ?? { field: 'daysLate', dir: 'desc' } });
}

// ================================================================ ledgers

async function ledgerOf(orderWhere: Prisma.OrderWhereInput): Promise<Ledger> {
  await ensureInstallmentStatuses();
  const today = todayKey();
  const orders = await prisma.order.findMany({
    where: orderWhere,
    select: { id: true, status: true, total: true, advance: true, deliveryCharge: true },
  });
  const ids = orders.map((o) => o.id);
  const [installmentRows, paymentRows, refundRows] = await Promise.all([
    prisma.installment.findMany({
      where: { orderId: { in: ids } },
      include: installmentInclude,
      orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
    }),
    prisma.payment.findMany({
      where: { orderId: { in: ids } },
      include: paymentInclude,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.refund.findMany({ where: { orderId: { in: ids } }, include: refundInclude, orderBy: { createdAt: 'desc' } }),
  ]);
  const refunds = refundRows.map(toRefund);
  const installments = installmentRows.map((row) => toInstallment(row, today));
  const payments = paymentRows.map(toPayment);
  const live = orders.filter((o) => o.status !== 'CANCELLED' && o.status !== 'REJECTED');
  const sum = <T>(items: T[], pick: (item: T) => number) => items.reduce((total, item) => total + pick(item), 0);
  const lateFees = sum(installments, (i) => i.lateFee);
  const totalPayable =
    sum(
      live.filter((o) => o.status !== 'RETURNED'),
      (o) => o.total + o.deliveryCharge,
    ) + lateFees;
  const paid = sum(payments, (p) => p.amount);
  const next = installments.find((i) => i.status !== 'PAID');
  return {
    totalPayable,
    advance: sum(live, (o) => o.advance),
    paid,
    remaining: Math.max(0, totalPayable - paid),
    overdue: sum(
      installments.filter((i) => i.status === 'OVERDUE'),
      remainingOf,
    ),
    lateFees,
    nextDue: next ? { date: next.dueDate, amount: remainingOf(next) } : null,
    installments,
    payments,
    refunded: sum(refunds, (r) => r.amount),
    refunds,
  };
}

export async function orderLedger(orderNumber: string): Promise<Ledger> {
  const order = await prisma.order.findUnique({
    where: { orderNumber: orderNumber.toUpperCase() },
    select: { id: true },
  });
  if (!order) fail(404, 'Order not found');
  return ledgerOf({ id: order.id });
}

export async function customerLedger(customerId: string): Promise<Ledger> {
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } });
  if (!customer) fail(404, 'Customer not found');
  return ledgerOf({ customerId });
}

export async function payment(id: string): Promise<Payment> {
  const row = await prisma.payment.findUnique({ where: { id }, include: paymentInclude });
  return row ? toPayment(row) : fail(404, 'Receipt not found');
}

// ================================================================ payments and follow-ups

/**
 * Records a (partial) installment payment. The optional late fee comes from the settings, is added
 * to the installment first and charged once. The update is conditional on the amount paid so far,
 * so two people recording the same payment at once cannot both succeed.
 */
export async function recordPayment(actor: Express.AuthUser, request: RecordPaymentRequest): Promise<Payment> {
  const today = todayKey();
  if (!PAYMENT_METHODS.includes(request.method)) fail(422, 'Choose a payment method.');
  if (!request.date || request.date > today) fail(422, 'The payment date cannot be in the future.');
  const settings = await getSettings();

  const id = await transaction(async (tx) => {
    const stored =
      (await tx.installment.findUnique({
        where: { id: request.installmentId },
        include: { order: true, customer: true },
      })) ?? fail(404, 'Installment not found');
    const dueDate = fromDbDate(stored.dueDate);
    const feeDue = lateFeeDue(
      { amount: stored.amount, lateFee: stored.lateFee, dueDate },
      settings.lateFee,
      request.date,
    );
    // Waiving a late fee that is due is a decision someone answers for: it needs a reason (M9).
    if (feeDue > 0 && !request.applyLateFee && !request.note.trim()) {
      fail(422, `A late fee of ${formatRs(feeDue)} is due. Add it, or write in the note why it is waived.`);
    }
    const fee = request.applyLateFee ? feeDue : 0;
    const lateFee = stored.lateFee + fee;
    const remaining = remainingOf({ amount: stored.amount, lateFee, paidAmount: stored.paidAmount });
    if (remaining === 0) fail(422, 'This installment is already paid.');
    if (!Number.isInteger(request.amount) || request.amount <= 0) fail(422, 'Enter an amount in whole rupees above 0.');
    if (request.amount > remaining)
      fail(422, `The amount is more than what is left on this installment (${formatRs(remaining)}).`);

    const paidAmount = stored.paidAmount + request.amount;
    const fullyPaid = paidAmount >= stored.amount + lateFee;
    const updated = await tx.installment.updateMany({
      where: { id: stored.id, paidAmount: stored.paidAmount, lateFee: stored.lateFee },
      data: {
        lateFee,
        paidAmount,
        paidAt: fullyPaid ? new Date(`${request.date}T${new Date().toTimeString().slice(0, 8)}`) : stored.paidAt,
        status: installmentStatus({ amount: stored.amount, lateFee, paidAmount, dueDate }, today),
      },
    });
    if (updated.count === 0) fail(409, 'This installment was just updated by someone else. Reload and try again.');

    const receiptNo = request.receiptNo.trim() || (await nextReceiptNo(tx, request.date));
    await assertReceiptFree(tx, receiptNo);
    const payment = await tx.payment.create({
      data: {
        orderId: stored.orderId,
        customerId: stored.customerId,
        installmentId: stored.id,
        kind: 'INSTALLMENT',
        amount: request.amount,
        lateFee: Math.min(fee, request.amount),
        method: request.method,
        date: toDbDate(request.date),
        receiptNo,
        note: request.note.trim(),
        recordedById: actor.id,
        recordedByName: actor.name,
      },
    });
    const orderNumber = stored.order.orderNumber;
    await logActivity(
      tx,
      actor,
      'PAYMENT_RECORDED',
      'order',
      orderNumber,
      `Recorded ${formatRs(request.amount)} for ${orderNumber} (installment ${stored.number}/${stored.totalCount})`,
    );
    await notify(tx, {
      type: 'PAYMENT',
      title: `${formatRs(request.amount)} received`,
      message: `${stored.customer.fullName} paid installment ${stored.number} of ${orderNumber}.`,
      link: `/admin/orders/${orderNumber}`,
    });
    return payment.id;
  });
  return payment(id);
}

export async function addFollowUp(
  actor: Express.AuthUser,
  installmentId: string,
  input: FollowUpInput,
): Promise<Installment> {
  if (input.promiseToPay && input.promiseToPay < todayKey())
    fail(422, 'The promise-to-pay date cannot be in the past.');
  await transaction(async (tx) => {
    const stored =
      (await tx.installment.findUnique({
        where: { id: installmentId },
        include: { order: { select: { orderNumber: true } } },
      })) ?? fail(404, 'Installment not found');
    const promise = input.promiseToPay ? toDbDate(input.promiseToPay) : null;
    await tx.followUp.create({
      data: { installmentId, byId: actor.id, byName: actor.name, note: input.note, promiseToPay: promise },
    });
    if (promise) await tx.installment.update({ where: { id: installmentId }, data: { promiseToPay: promise } });
    await logActivity(
      tx,
      actor,
      'ORDER_UPDATED',
      'order',
      stored.order.orderNumber,
      `Recovery follow-up on ${stored.order.orderNumber}`,
    );
  });
  const row = await prisma.installment.findUniqueOrThrow({ where: { id: installmentId }, include: installmentInclude });
  return toInstallment(row, todayKey());
}

// ================================================================ summary

const sumOf = (value: number | null | undefined) => value ?? 0;

/** GET /admin/finance/summary: collections, expectations, overdue, recovery rate, last 6 months. */
export async function summary(): Promise<FinanceSummary> {
  await ensureInstallmentStatuses();
  const today = todayKey();
  const month = today.slice(0, 7);
  const monthStart = `${month}-01`;
  const monthEnd = toDateKey(addDays(addMonths(fromDateKey(monthStart), 1), -1));
  const day = toDbDate(today);
  const inMonth = { gte: toDbDate(monthStart), lte: toDbDate(monthEnd) };

  const [today$, month$, expected, overdue, dueSoFar, advance, outstanding, byMethod, recent] = await Promise.all([
    prisma.payment.aggregate({ where: { date: day }, _sum: { amount: true } }),
    prisma.payment.aggregate({ where: { date: inMonth }, _sum: { amount: true } }),
    prisma.installment.aggregate({ where: { dueDate: inMonth }, _sum: { amount: true, lateFee: true } }),
    prisma.installment.aggregate({
      where: { status: 'OVERDUE' },
      _sum: { amount: true, lateFee: true, paidAmount: true },
      _count: { _all: true },
    }),
    prisma.installment.aggregate({
      where: { dueDate: { gte: toDbDate(monthStart), lte: day } },
      _sum: { amount: true, lateFee: true, paidAmount: true },
    }),
    prisma.payment.aggregate({ where: { kind: 'ADVANCE' }, _sum: { amount: true } }),
    prisma.installment.aggregate({
      where: { status: { not: 'PAID' } },
      _sum: { amount: true, lateFee: true, paidAmount: true },
    }),
    prisma.payment.groupBy({ by: ['method'], where: { date: inMonth }, _sum: { amount: true } }),
    prisma.payment.findMany({ include: paymentInclude, orderBy: { createdAt: 'desc' }, take: 10 }),
  ]);

  const refundedThisMonth = sumOf(
    (await prisma.refund.aggregate({ where: { date: inMonth }, _sum: { amount: true } }))._sum.amount,
  );
  const months = Array.from({ length: 6 }, (_, index) =>
    toDateKey(addMonths(fromDateKey(monthStart), index - 5)).slice(0, 7),
  );
  const monthly = await Promise.all(
    months.map(async (m) => {
      const range = {
        gte: toDbDate(`${m}-01`),
        lte: toDbDate(toDateKey(addDays(addMonths(fromDateKey(`${m}-01`), 1), -1))),
      };
      const [collected, due] = await Promise.all([
        prisma.payment.aggregate({ where: { date: range }, _sum: { amount: true } }),
        prisma.installment.aggregate({ where: { dueDate: range }, _sum: { amount: true } }),
      ]);
      return { month: m, collected: sumOf(collected._sum.amount), expected: sumOf(due._sum.amount) };
    }),
  );

  const dueTotal = sumOf(dueSoFar._sum.amount) + sumOf(dueSoFar._sum.lateFee);
  return {
    collectedToday: sumOf(today$._sum.amount),
    collectedThisMonth: sumOf(month$._sum.amount),
    refundedThisMonth,
    netThisMonth: sumOf(month$._sum.amount) - refundedThisMonth,
    expectedThisMonth: sumOf(expected._sum.amount) + sumOf(expected._sum.lateFee),
    overdueTotal: sumOf(overdue._sum.amount) + sumOf(overdue._sum.lateFee) - sumOf(overdue._sum.paidAmount),
    overdueCount: overdue._count._all,
    recoveryRate: dueTotal
      ? Math.round((Math.min(sumOf(dueSoFar._sum.paidAmount), dueTotal) / dueTotal) * 1000) / 10
      : 100,
    advanceCollected: sumOf(advance._sum.amount),
    outstanding: sumOf(outstanding._sum.amount) + sumOf(outstanding._sum.lateFee) - sumOf(outstanding._sum.paidAmount),
    monthly,
    byMethod: PAYMENT_METHODS.map((method) => ({
      method,
      amount: sumOf(byMethod.find((m) => m.method === method)?._sum.amount),
    })),
    recentPayments: recent.map(toPayment),
  };
}
