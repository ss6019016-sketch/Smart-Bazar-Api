import { daysBetween } from '../utils/dates.js';
import { type LateFeeRule } from './system.model.js';
export const INSTALLMENT_STATUSES = ['UPCOMING', 'DUE', 'PARTIAL', 'OVERDUE', 'PAID'] as const;
export type InstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];

export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  UPCOMING: 'Upcoming',
  DUE: 'Due today',
  PARTIAL: 'Partially paid',
  OVERDUE: 'Overdue',
  PAID: 'Paid',
};

export const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'JAZZCASH', 'EASYPAISA'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
  JAZZCASH: 'JazzCash',
  EASYPAISA: 'Easypaisa',
};

export interface FollowUp {
  id: string;
  at: string;
  byName: string;
  note: string;
  /** Date (YYYY-MM-DD) the customer promised to pay, if any. */
  promiseToPay: string | null;
}

/** One monthly installment of an order. */
export interface Installment {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  city: string;
  /** 1-based position in the schedule. */
  number: number;
  totalCount: number;
  /** YYYY-MM-DD */
  dueDate: string;
  amount: number;
  /** Late fee added when the installment was paid late. */
  lateFee: number;
  paidAmount: number;
  paidAt: string | null;
  /** Computed by the server from the dates and amounts. */
  status: InstallmentStatus;
  /** Days past the due date while unpaid (0 when not overdue). */
  daysLate: number;
  promiseToPay: string | null;
  followUps: FollowUp[];
  /** Recovery officer responsible (staff id). */
  assignedTo: string | null;
}

export const PAYMENT_KINDS = ['ADVANCE', 'INSTALLMENT'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = {
  ADVANCE: 'Advance',
  INSTALLMENT: 'Installment',
};

export interface Payment {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  installmentId: string | null;
  installmentNumber: number | null;
  kind: PaymentKind;
  amount: number;
  /** Part of `amount` that paid a late fee. */
  lateFee: number;
  method: PaymentMethod;
  /** YYYY-MM-DD */
  date: string;
  receiptNo: string;
  note: string;
  recordedByName: string;
  createdAt: string;
}

/** Body of POST /admin/payments. */
export interface RecordPaymentRequest {
  installmentId: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  receiptNo: string;
  note: string;
  applyLateFee: boolean;
}

/** Money given back on a returned or cancelled order (kept apart from payments). */
export interface Refund {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  amount: number;
  method: PaymentMethod;
  /** YYYY-MM-DD */
  date: string;
  /** REF-YYMMDD-NNNN or the number of the paper voucher. */
  receiptNo: string;
  reason: string;
  recordedByName: string;
  createdAt: string;
}

/** Body of POST /admin/orders/:orderNumber/refunds. */
export interface RecordRefundRequest {
  amount: number;
  method: PaymentMethod;
  date: string;
  receiptNo: string;
  reason: string;
}

/** Body of POST /admin/installments/:id/follow-ups. */
export interface FollowUpInput {
  note: string;
  promiseToPay: string | null;
}

/** Money summary of one order or one customer. */
export interface Ledger {
  totalPayable: number;
  advance: number;
  paid: number;
  remaining: number;
  overdue: number;
  lateFees: number;
  nextDue: { date: string; amount: number } | null;
  installments: Installment[];
  payments: Payment[];
  /** Money given back (returned or cancelled orders). `paid` stays what came in. */
  refunded: number;
  refunds: Refund[];
}

/** GET /admin/finance/summary */
export interface FinanceSummary {
  collectedToday: number;
  collectedThisMonth: number;
  /** Refunds given this month, and collected minus refunds. */
  refundedThisMonth: number;
  netThisMonth: number;
  expectedThisMonth: number;
  overdueTotal: number;
  overdueCount: number;
  /** Percent of the amount due so far this month that has been collected. */
  recoveryRate: number;
  advanceCollected: number;
  outstanding: number;
  monthly: { month: string; collected: number; expected: number }[];
  byMethod: { method: PaymentMethod; amount: number }[];
  recentPayments: Payment[];
}

/** Late fee preview for the record-payment dialog. */
/** Late fee owed on an installment paid on `onDate` (YYYY-MM-DD): charged once, after the grace days. */
export function lateFeeDue(
  installment: Pick<Installment, 'amount' | 'lateFee' | 'dueDate'>,
  rule: LateFeeRule,
  onDate: string,
): number {
  if (!rule.enabled || installment.lateFee > 0 || daysBetween(installment.dueDate, onDate) <= rule.graceDays) {
    return 0;
  }
  const fee = rule.type === 'FIXED' ? rule.value : Math.round((installment.amount * rule.value) / 100);
  // Settings saved before the cap existed have no maxAmount: no cap.
  return rule.maxAmount ? Math.min(fee, rule.maxAmount) : fee;
}
