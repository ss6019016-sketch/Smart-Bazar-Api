import { type PaymentMethod } from './finance.model.js';
import { type SelectedInstallmentPlan } from './installment.model.js';

export const ORDER_STATUSES = [
  'PLACED',
  'VERIFICATION_PENDING',
  'VERIFIED',
  'APPROVED',
  'DISPATCHED',
  'DELIVERED',
  'REJECTED',
  'CANCELLED',
  'RETURNED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  VERIFICATION_PENDING: 'Verification pending',
  VERIFIED: 'Verified',
  APPROVED: 'Approved',
  DISPATCHED: 'Dispatched',
  DELIVERED: 'Delivered',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
};

/** Allowed workflow: an order can only move to one of these next statuses. */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PLACED: ['VERIFICATION_PENDING', 'REJECTED', 'CANCELLED'],
  VERIFICATION_PENDING: ['VERIFIED', 'REJECTED', 'CANCELLED'],
  VERIFIED: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  REJECTED: [],
  CANCELLED: [],
  RETURNED: [],
};

/** Statuses set by verification staff (orders.verify); the rest need orders.edit. */
export const VERIFY_STATUSES: readonly OrderStatus[] = ['VERIFICATION_PENDING', 'VERIFIED', 'APPROVED', 'REJECTED'];

/** Statuses that need a written reason. */
export const STATUSES_NEEDING_REASON: readonly OrderStatus[] = ['REJECTED', 'CANCELLED', 'RETURNED'];

export const ORDER_SOURCES = ['WEBSITE', 'WHATSAPP', 'PHONE'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  WEBSITE: 'Website',
  WHATSAPP: 'WhatsApp',
  PHONE: 'Phone call',
};

export interface OrderCustomer {
  fullName: string;
  /** Pakistani mobile number, normalised to 03XXXXXXXXX. */
  phone: string;
  /** Optional, format 12345-1234567-1. */
  cnic?: string;
  city: string;
  address: string;
  notes?: string;
}

export interface OrderLine {
  productId: string;
  slug: string;
  name: string;
  brand: string;
  categorySlug: string;
  image: string;
  /** Cash price at the time of ordering (Rs). */
  price: number;
  quantity: number;
  plan: SelectedInstallmentPlan;
}

/** Body sent to POST /orders. */
export interface CreateOrderRequest {
  customer: OrderCustomer;
  items: {
    productId: string;
    quantity: number;
    tenureMonths: number;
    advance: number;
  }[];
}

export interface OrderStatusEvent {
  status: OrderStatus;
  /** ISO date-time. */
  at: string;
  note: string;
  /** Who made the change: a staff name, "Customer" or "System". */
  by: string;
}

export interface OrderTotals {
  advance: number;
  monthly: number;
  /** Sum of all plan totals (excludes delivery). */
  total: number;
  /** Paid with the advance on delivery. */
  deliveryCharge: number;
}

/** Order as returned by the public endpoints. */
export interface Order {
  id: string;
  /** Human-friendly number shown to the customer, e.g. SB-261215-4821. */
  orderNumber: string;
  status: OrderStatus;
  customer: OrderCustomer;
  items: OrderLine[];
  totals: OrderTotals;
  history: OrderStatusEvent[];
  createdAt: string;
  estimatedDelivery: string;
  deliveredAt?: string;
  /**
   * Only in the POST /orders response: the secret that opens the order-success page
   * (GET /orders/:orderNumber with header X-Order-Token). Never returned anywhere else.
   */
  viewToken?: string;
}

// ---------------------------------------------------------------- Admin-only order data

export const VERIFICATION_CHECKS = [
  { key: 'cnicFront', label: 'CNIC front uploaded', required: true },
  { key: 'cnicBack', label: 'CNIC back uploaded', required: true },
  { key: 'cnicValid', label: 'CNIC number valid', required: true },
  { key: 'phoneVerified', label: 'Phone verified by call', required: true },
  { key: 'addressVerified', label: 'Address verified', required: true },
  { key: 'reference', label: 'Reference / guarantor details collected', required: true },
  { key: 'incomeProof', label: 'Salary / income proof (if needed)', required: false },
] as const;
export type VerificationCheckKey = (typeof VERIFICATION_CHECKS)[number]['key'];

export const CALL_OUTCOMES = ['VERIFIED', 'NO_ANSWER', 'CALL_BACK', 'WRONG_NUMBER', 'DECLINED'] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const CALL_OUTCOME_LABELS: Record<CallOutcome, string> = {
  VERIFIED: 'Details confirmed',
  NO_ANSWER: 'No answer',
  CALL_BACK: 'Asked to call back',
  WRONG_NUMBER: 'Wrong number',
  DECLINED: 'Customer declined',
};

export const DOCUMENT_KINDS = ['CNIC_FRONT', 'CNIC_BACK', 'INCOME_PROOF', 'UTILITY_BILL', 'OTHER'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  CNIC_FRONT: 'CNIC front',
  CNIC_BACK: 'CNIC back',
  INCOME_PROOF: 'Income proof',
  UTILITY_BILL: 'Utility bill',
  OTHER: 'Other',
};

export interface CallLog {
  id: string;
  at: string;
  officerName: string;
  outcome: CallOutcome;
  notes: string;
}

export interface OrderDocument {
  id: string;
  kind: DocumentKind;
  name: string;
  url: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface GuarantorDetails {
  name: string;
  phone: string;
  relation: string;
  cnic: string;
}

export interface VerificationRecord {
  checks: Record<VerificationCheckKey, boolean>;
  reference: GuarantorDetails | null;
  callLogs: CallLog[];
  documents: OrderDocument[];
}

export interface InternalNote {
  id: string;
  at: string;
  authorName: string;
  text: string;
}

export const ORDER_FLAGS = ['BLACKLISTED_CUSTOMER', 'DUPLICATE_CUSTOMER', 'ADDRESS_CHANGED'] as const;
export type OrderFlag = (typeof ORDER_FLAGS)[number];

/** Full order as seen in the admin panel. */
export interface AdminOrder extends Order {
  source: OrderSource;
  customerId: string;
  /** Staff id of the officer handling the order. */
  assignedTo: string | null;
  assignedToName: string | null;
  verification: VerificationRecord;
  notes: InternalNote[];
  flags: OrderFlag[];
  /** Reason given when rejected, cancelled or returned. */
  closingReason: string | null;
}

/** Body of POST /admin/orders (manual order from phone / WhatsApp). */
export interface AdminCreateOrderRequest extends CreateOrderRequest {
  source: OrderSource;
  assignedTo: string | null;
}

/** Body of PATCH /admin/orders/:orderNumber/status. */
export interface OrderStatusChange {
  status: OrderStatus;
  note: string;
  /** Required for REJECTED, CANCELLED and RETURNED. */
  reason?: string;
  /** For DELIVERED: record the advance collected by the rider. */
  advancePayment?: { method: PaymentMethod; receiptNo: string };
}

/** Body of PATCH /admin/orders/:orderNumber/verification. */
export interface VerificationUpdate {
  checks: Record<VerificationCheckKey, boolean>;
  reference: GuarantorDetails | null;
}

/** Body of POST /admin/orders/:orderNumber/calls. */
export interface CallLogInput {
  outcome: CallOutcome;
  notes: string;
}

/** Body of POST /admin/orders/:orderNumber/documents. */
export interface OrderDocumentInput {
  kind: DocumentKind;
  name: string;
  url: string;
}

/** Score 0–100 shown on the verification tab. */
export function verificationScore(record: VerificationRecord): number {
  const weights = VERIFICATION_CHECKS.map((check) => (check.required ? 14 : 6));
  const earned = VERIFICATION_CHECKS.reduce(
    (sum, check, index) => sum + (record.checks[check.key] ? weights[index] : 0),
    0,
  );
  const connected = record.callLogs.some((log) => log.outcome === 'VERIFIED') ? 10 : 0;
  return Math.min(100, earned + connected);
}

export function isVerificationComplete(record: VerificationRecord): boolean {
  return VERIFICATION_CHECKS.every((check) => !check.required || record.checks[check.key]);
}

export function emptyVerification(): VerificationRecord {
  return {
    checks: {
      cnicFront: false,
      cnicBack: false,
      cnicValid: false,
      phoneVerified: false,
      addressVerified: false,
      reference: false,
      incomeProof: false,
    },
    reference: null,
    callLogs: [],
    documents: [],
  };
}
