import type { AdminOrder } from '../../src/contracts/index.js';
import { addMonths, fromDateKey, toDateKey } from '../../src/utils/dates.js';
import { newId } from '../../src/utils/ids.js';
import type { StoredInstallment } from './seed-types.js';

export { STATUS_NOTES, deliveryChargeFor, remainingOf } from '../../src/domain/rules.js';

/** Monthly schedule of an order (same rule as src/domain/rules.ts buildScheduleRows). */
export function buildSchedule(order: AdminOrder, baseDate: string, assignedTo: string | null): StoredInstallment[] {
  const months = Math.max(...order.items.map((item) => item.plan.tenureMonths));
  const base = fromDateKey(baseDate);
  return Array.from({ length: months }, (_, index) => {
    const number = index + 1;
    const amount = order.items.reduce(
      (sum, item) => sum + (number <= item.plan.tenureMonths ? item.plan.monthly * item.quantity : 0),
      0,
    );
    return {
      id: newId('ins'),
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customer.fullName,
      customerPhone: order.customer.phone,
      city: order.customer.city,
      number,
      totalCount: months,
      dueDate: toDateKey(addMonths(base, number)),
      amount,
      lateFee: 0,
      paidAmount: 0,
      paidAt: null,
      promiseToPay: null,
      followUps: [],
      assignedTo,
    };
  });
}
