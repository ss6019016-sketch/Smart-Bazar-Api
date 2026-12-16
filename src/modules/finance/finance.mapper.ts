import type { Installment, Payment } from '../../contracts/index.js';
import { installmentStatus } from '../../domain/rules.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { daysBetween, fromDbDate } from '../../utils/dates.js';

export const installmentInclude = {
  order: { select: { orderNumber: true, customerCity: true } },
  customer: { select: { fullName: true, phone: true } },
  followUps: { orderBy: { at: 'desc' } },
} satisfies Prisma.InstallmentInclude;

export type InstallmentRow = Prisma.InstallmentGetPayload<{ include: typeof installmentInclude }>;

export const paymentInclude = {
  order: { select: { orderNumber: true } },
  customer: { select: { fullName: true } },
  installment: { select: { number: true } },
} satisfies Prisma.PaymentInclude;

export type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

/** Installment with the status and days late computed for `today`. */
export function toInstallment(row: InstallmentRow, today: string): Installment {
  const money = {
    amount: row.amount,
    lateFee: row.lateFee,
    paidAmount: row.paidAmount,
    dueDate: fromDbDate(row.dueDate),
  };
  const status = installmentStatus(money, today);
  return {
    id: row.id,
    orderId: row.orderId,
    orderNumber: row.order.orderNumber,
    customerId: row.customerId,
    customerName: row.customer.fullName,
    customerPhone: row.customer.phone,
    city: row.order.customerCity,
    number: row.number,
    totalCount: row.totalCount,
    dueDate: money.dueDate,
    amount: row.amount,
    lateFee: row.lateFee,
    paidAmount: row.paidAmount,
    paidAt: row.paidAt?.toISOString() ?? null,
    status,
    daysLate: status === 'OVERDUE' ? daysBetween(money.dueDate, today) : 0,
    promiseToPay: row.promiseToPay ? fromDbDate(row.promiseToPay) : null,
    followUps: row.followUps.map((f) => ({
      id: f.id,
      at: f.at.toISOString(),
      byName: f.byName,
      note: f.note,
      promiseToPay: f.promiseToPay ? fromDbDate(f.promiseToPay) : null,
    })),
    assignedTo: row.assignedToId,
  };
}

export function toPayment(row: PaymentRow): Payment {
  return {
    id: row.id,
    orderId: row.orderId,
    orderNumber: row.order.orderNumber,
    customerId: row.customerId,
    customerName: row.customer.fullName,
    installmentId: row.installmentId,
    installmentNumber: row.installment?.number ?? null,
    kind: row.kind,
    amount: row.amount,
    lateFee: row.lateFee,
    method: row.method,
    date: fromDbDate(row.date),
    receiptNo: row.receiptNo,
    note: row.note,
    recordedByName: row.recordedByName,
    createdAt: row.createdAt.toISOString(),
  };
}
