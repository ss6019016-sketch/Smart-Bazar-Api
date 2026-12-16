import {
  type InstallmentStatus,
  type OrderStatus,
  type Permission,
  ROLE_PERMISSIONS,
  type Role,
  type SelectedInstallmentPlan,
  type StockStatus,
} from '../contracts/index.js';
import { addMonths, fromDateKey, toDateKey } from '../utils/dates.js';

/**
 * Business rules shared by the services and the seed. They are the same rules
 * as the Angular mock backend (src/app/core/mock-backend/rules.ts).
 */

/** Default history note for each status (also the note shown to customers on Track Order). */
export const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order received. Our team will call you for verification.',
  VERIFICATION_PENDING: 'Verification call started.',
  VERIFIED: 'Customer details verified.',
  APPROVED: 'Installment plan approved.',
  DISPATCHED: 'Handed over to the delivery team.',
  DELIVERED: 'Delivered to the customer.',
  REJECTED: 'Order rejected.',
  CANCELLED: 'Order cancelled.',
  RETURNED: 'Product returned.',
};

/** Statuses an order is "open" in (counted as assigned work). */
export const OPEN_STATUSES: readonly OrderStatus[] = [
  'PLACED',
  'VERIFICATION_PENDING',
  'VERIFIED',
  'APPROVED',
  'DISPATCHED',
];

/** Statuses in which the verification checklist can still change. */
export const VERIFICATION_OPEN: readonly OrderStatus[] = ['PLACED', 'VERIFICATION_PENDING', 'VERIFIED'];

export function roleCan(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function stockStatusFor(quantity: number, threshold: number): StockStatus {
  if (quantity <= 0) {
    return 'out_of_stock';
  }
  return quantity <= threshold ? 'low_stock' : 'in_stock';
}

/** Delivery charge for a city from the settings (unknown cities use "Other"). */
export function deliveryChargeFor(city: string, cities: { name: string; charge: number }[]): number {
  return (cities.find((c) => c.name === city) ?? cities.find((c) => c.name === 'Other'))?.charge ?? 0;
}

export interface ScheduleLine {
  quantity: number;
  plan: Pick<SelectedInstallmentPlan, 'tenureMonths' | 'monthly'>;
}

export interface ScheduleRow {
  number: number;
  totalCount: number;
  dueDate: string;
  amount: number;
}

/**
 * Monthly schedule of an order. Installment n is due n months after `baseDate` (the delivery date,
 * or the expected delivery date before delivery). Lines with different tenures each pay for their
 * own number of months.
 */
export function buildScheduleRows(lines: ScheduleLine[], baseDate: string): ScheduleRow[] {
  const months = Math.max(0, ...lines.map((line) => line.plan.tenureMonths));
  const base = fromDateKey(baseDate);
  return Array.from({ length: months }, (_, index) => {
    const number = index + 1;
    return {
      number,
      totalCount: months,
      dueDate: toDateKey(addMonths(base, number)),
      amount: lines.reduce(
        (sum, line) => sum + (number <= line.plan.tenureMonths ? line.plan.monthly * line.quantity : 0),
        0,
      ),
    };
  });
}

export interface InstallmentMoney {
  amount: number;
  lateFee: number;
  paidAmount: number;
  dueDate: string;
}

export function remainingOf(installment: Pick<InstallmentMoney, 'amount' | 'lateFee' | 'paidAmount'>): number {
  return Math.max(0, installment.amount + installment.lateFee - installment.paidAmount);
}

/** Status of an installment on `today` (YYYY-MM-DD). */
export function installmentStatus(installment: InstallmentMoney, today: string): InstallmentStatus {
  if (remainingOf(installment) === 0) {
    return 'PAID';
  }
  if (installment.dueDate < today) {
    return 'OVERDUE';
  }
  if (installment.paidAmount > 0) {
    return 'PARTIAL';
  }
  return installment.dueDate === today ? 'DUE' : 'UPCOMING';
}
