import type { RecordRefundRequest, Refund } from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { transaction, type Db } from '../../prisma/client.js';
import { fromDbDate, todayKey, toDbDate } from '../../utils/dates.js';
import { fail } from '../../utils/http-error.js';
import { formatRs } from '../../utils/text.js';
import { logActivity, nextCounter, notify } from '../system/audit.js';

/** Orders whose money may be given back. */
export const REFUNDABLE_STATUSES = ['RETURNED', 'CANCELLED'] as const;

export const refundInclude = {
  order: { select: { orderNumber: true } },
  customer: { select: { fullName: true } },
} satisfies Prisma.RefundInclude;

type RefundRow = Prisma.RefundGetPayload<{ include: typeof refundInclude }>;

export function toRefund(row: RefundRow): Refund {
  return {
    id: row.id,
    orderId: row.orderId,
    orderNumber: row.order.orderNumber,
    customerId: row.customerId,
    customerName: row.customer.fullName,
    amount: row.amount,
    method: row.method,
    date: fromDbDate(row.date),
    receiptNo: row.receiptNo,
    reason: row.reason,
    recordedByName: row.recordedByName,
    createdAt: row.createdAt.toISOString(),
  };
}

/** REF-YYMMDD-NNNN: a per-day sequence of refund vouchers. */
async function nextRefundNo(db: Db, date: string): Promise<string> {
  const stamp = date.slice(2).replace(/-/g, '');
  return `REF-${stamp}-${String(await nextCounter(db, `refund:${stamp}`)).padStart(4, '0')}`;
}

/** Paid in and refunded so far for one order. */
export async function refundBalance(db: Db, orderId: string): Promise<{ paid: number; refunded: number }> {
  const [paid, refunded] = await Promise.all([
    db.payment.aggregate({ where: { orderId }, _sum: { amount: true } }),
    db.refund.aggregate({ where: { orderId }, _sum: { amount: true } }),
  ]);
  return { paid: paid._sum.amount ?? 0, refunded: refunded._sum.amount ?? 0 };
}

/**
 * Records money given back for a returned or cancelled order. Never more than was paid minus earlier
 * refunds: the order row is locked first, so two refunds at once cannot both pass the check.
 */
export async function recordRefund(
  actor: Express.AuthUser,
  orderNumber: string,
  request: RecordRefundRequest,
): Promise<Refund> {
  const today = todayKey();
  if (request.date > today) fail(422, 'The refund date cannot be in the future.');
  return transaction(async (tx) => {
    const order =
      (await tx.order.findUnique({
        where: { orderNumber: orderNumber.trim().toUpperCase() },
        select: { id: true, orderNumber: true, status: true, customerId: true, customerName: true },
      })) ?? fail(404, 'Order not found');
    if (!(REFUNDABLE_STATUSES as readonly string[]).includes(order.status)) {
      fail(422, 'Refunds can only be recorded for returned or cancelled orders.');
    }
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
    const { paid, refunded } = await refundBalance(tx, order.id);
    const refundable = paid - refunded;
    if (refundable <= 0) fail(422, 'Nothing is left to refund on this order.');
    if (request.amount > refundable) {
      fail(422, `The refund is more than what can be given back on this order (${formatRs(refundable)}).`);
    }
    const receiptNo = request.receiptNo.trim() || (await nextRefundNo(tx, request.date));
    if (await tx.refund.findUnique({ where: { receiptNo }, select: { id: true } })) {
      fail(409, `Voucher number ${receiptNo} is already used by another refund.`);
    }
    const row = await tx.refund.create({
      data: {
        orderId: order.id,
        customerId: order.customerId,
        amount: request.amount,
        method: request.method,
        date: toDbDate(request.date),
        receiptNo,
        reason: request.reason.trim(),
        recordedById: actor.id,
        recordedByName: actor.name,
      },
      include: refundInclude,
    });
    await logActivity(
      tx,
      actor,
      'PAYMENT_RECORDED',
      'order',
      order.orderNumber,
      `Refunded ${formatRs(request.amount)} on ${order.orderNumber} (${receiptNo})`,
    );
    await notify(tx, {
      type: 'PAYMENT',
      title: `Refund of ${formatRs(request.amount)} on ${order.orderNumber}`,
      message: `${actor.name} recorded a refund to ${order.customerName}. Reason: ${request.reason.trim()}`,
      link: `/admin/orders/${order.orderNumber}`,
    });
    return toRefund(row);
  });
}
