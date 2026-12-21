import {
  ORDER_STATUS_LABELS,
  ORDER_TRANSITIONS,
  STATUSES_NEEDING_REASON,
  VERIFICATION_CHECKS,
  VERIFY_STATUSES,
  type OrderStatus,
  type OrderStatusChange,
} from '../../contracts/index.js';
import { STATUS_NOTES, roleCan } from '../../domain/rules.js';
import type { Tx } from '../../prisma/client.js';
import { addDays, fromDbDate, todayKey, toDateKey, toDbDate } from '../../utils/dates.js';
import { fail } from '../../utils/http-error.js';
import { createSchedule, rebaseSchedule, recordAdvance, removeUnpaid } from '../finance/schedule.js';
import { availableOf, moveStock, releaseStock, reserveStock } from '../inventory/stock.js';
import { logActivity, notify } from '../system/audit.js';
import { orderInclude, type OrderRow } from './order.mapper.js';

/** Who changes the status (a staff member; `role` drives the per-status permission). */
export interface WorkflowActor {
  id: string;
  name: string;
  role: Express.AuthUser['role'];
}

const label = (status: OrderStatus) => ORDER_STATUS_LABELS[status];

/** True when every required check of the verification checklist is ticked. */
export function isVerificationComplete(order: OrderRow): boolean {
  const checks = order.verification;
  return VERIFICATION_CHECKS.every((check) => !check.required || Boolean(checks?.[check.key]));
}

/**
 * Moves an order to a new status, inside the caller's transaction. All checks run before any write
 * (docs/API_CONTRACT.md, "Order workflow"):
 *  1. the move must be allowed by ORDER_TRANSITIONS;
 *  2. verification statuses need orders.verify, the others orders.edit (403);
 *  3. VERIFIED / APPROVED need the six required checks;
 *  4. REJECTED / CANCELLED / RETURNED need a reason;
 *  5. APPROVED is refused for blacklisted customers;
 *  6. APPROVED holds the stock of every line (422 when not enough is available), DISPATCHED turns
 *     the hold into a sale, CANCELLED after approval gives it back.
 * Then the side effects (schedule, stock, payments), the history entry, the activity log and the
 * notification are written.
 */
export async function applyStatus(
  tx: Tx,
  order: OrderRow,
  change: OrderStatusChange,
  actor: WorkflowActor,
): Promise<void> {
  const target = change.status;
  if (!ORDER_TRANSITIONS[order.status].includes(target)) {
    fail(422, `${order.orderNumber} is ${label(order.status)}; it cannot move to ${label(target)}.`);
  }
  if (!roleCan(actor.role, VERIFY_STATUSES.includes(target) ? 'orders.verify' : 'orders.edit')) {
    fail(403, `You do not have permission to mark orders as ${label(target)}.`);
  }
  if ((target === 'VERIFIED' || target === 'APPROVED') && !isVerificationComplete(order)) {
    fail(422, `Complete the required verification checks on ${order.orderNumber} first.`);
  }
  const reason = change.reason?.trim() ?? '';
  if (STATUSES_NEEDING_REASON.includes(target) && !reason) {
    fail(422, `A reason is required to mark an order as ${label(target)}.`);
  }
  if (target === 'APPROVED') {
    const customer = await tx.customer.findUnique({ where: { id: order.customerId }, select: { tags: true } });
    if (customer?.tags.includes('BLACKLISTED')) {
      fail(422, 'This customer is blacklisted. Remove the tag on the customer profile before approving.');
    }
  }
  if (target === 'DISPATCHED') {
    for (const line of order.items) {
      const product = line.productId
        ? await tx.product.findUnique({ where: { id: line.productId }, select: { stockQuantity: true } })
        : null;
      if (!product || product.stockQuantity < line.quantity) {
        fail(422, `Not enough stock to dispatch ${line.name}: ${product?.stockQuantity ?? 0} left.`);
      }
    }
  }
  if (target === 'APPROVED') {
    for (const line of order.items) {
      const product = line.productId
        ? await tx.product.findUnique({
            where: { id: line.productId },
            select: { stockQuantity: true, reservedQuantity: true },
          })
        : null;
      if (!product || availableOf(product) < line.quantity) {
        fail(
          422,
          `Not enough stock to approve ${line.name}: ${Math.max(0, product ? availableOf(product) : 0)} available.`,
        );
      }
    }
  }

  // Claim the order: fails when someone else changed its status in the meantime.
  const now = new Date();
  const today = todayKey();
  const claimed = await tx.order.updateMany({
    where: { id: order.id, status: order.status },
    data: { status: target, closingReason: reason || order.closingReason },
  });
  if (claimed.count === 0) {
    fail(409, `${order.orderNumber} was changed by someone else. Reload it and try again.`);
  }
  await tx.orderStatusHistory.create({
    data: {
      orderId: order.id,
      status: target,
      at: now,
      note: reason || change.note.trim() || STATUS_NOTES[target],
      byName: actor.name,
      byId: actor.id,
    },
  });

  const scheduleItems = order.items.map((item) => ({
    quantity: item.quantity,
    tenureMonths: item.tenureMonths,
    monthly: item.monthly,
  }));
  switch (target) {
    case 'APPROVED': {
      const current = fromDbDate(order.estimatedDelivery);
      const minimum = toDateKey(addDays(now, 2));
      const base = current > minimum ? current : minimum;
      await tx.order.update({ where: { id: order.id }, data: { estimatedDelivery: toDbDate(base) } });
      await createSchedule(tx, { id: order.id, customerId: order.customerId, items: scheduleItems }, base);
      for (const line of order.items) {
        if (line.productId) await reserveStock(tx, line.productId, line.quantity, line.name);
      }
      break;
    }
    case 'DISPATCHED':
      for (const line of order.items) {
        if (line.productId) {
          // The units held at approval leave the shelf now.
          await releaseStock(tx, line.productId, line.quantity, false);
          await moveStock(
            tx,
            line.productId,
            -line.quantity,
            'SALE',
            'Dispatched to customer',
            actor,
            order.orderNumber,
          );
        }
      }
      break;
    case 'DELIVERED':
      await tx.order.update({ where: { id: order.id }, data: { deliveredAt: now } });
      await rebaseSchedule(tx, order.id, today);
      if (change.advancePayment) {
        await recordAdvance(tx, order, change.advancePayment.method, change.advancePayment.receiptNo, actor);
      }
      break;
    case 'RETURNED':
      for (const line of order.items) {
        if (line.productId) {
          await moveStock(tx, line.productId, line.quantity, 'RETURN', reason, actor, order.orderNumber);
        }
      }
      await removeUnpaid(tx, order.id);
      break;
    case 'CANCELLED':
      if (order.status === 'APPROVED') {
        for (const line of order.items) {
          if (line.productId) await releaseStock(tx, line.productId, line.quantity);
        }
      }
      await removeUnpaid(tx, order.id);
      break;
    default:
      break;
  }

  await logActivity(
    tx,
    actor,
    'ORDER_STATUS',
    'order',
    order.orderNumber,
    `Changed ${order.orderNumber} from ${label(order.status)} to ${label(target)}`,
  );
  await notify(tx, {
    type: 'ORDER_STATUS',
    title: `${order.orderNumber} is ${label(target).toLowerCase()}`,
    message: `${actor.name} updated the order of ${order.customerName}.${reason ? ` Reason: ${reason}` : ''}`,
    link: `/admin/orders/${order.orderNumber}`,
  });
}

/** Loads an order with everything the workflow and the mapper need (404 when unknown). */
export async function findOrder(tx: Tx, orderNumber: string): Promise<OrderRow> {
  return (
    (await tx.order.findUnique({ where: { orderNumber: orderNumber.trim().toUpperCase() }, include: orderInclude })) ??
    fail(404, 'Order not found')
  );
}
