import { type InternalNote, type OrderDocument } from './order.model.js';

export const CUSTOMER_TAGS = ['GOOD_PAYER', 'RISKY', 'BLACKLISTED'] as const;
export type CustomerTag = (typeof CUSTOMER_TAGS)[number];

export const CUSTOMER_TAG_LABELS: Record<CustomerTag, string> = {
  GOOD_PAYER: 'Good payer',
  RISKY: 'Risky',
  BLACKLISTED: 'Blacklisted',
};

export interface Customer {
  id: string;
  fullName: string;
  /** 03XXXXXXXXX */
  phone: string;
  /** 12345-1234567-1, or empty when unknown. */
  cnic: string;
  city: string;
  address: string;
  tags: CustomerTag[];
  notes: InternalNote[];
  createdAt: string;
}

/** Row of GET /admin/customers (customer plus computed figures). */
export interface CustomerSummary extends Customer {
  orderCount: number;
  /** Total payable of all non-cancelled orders (Rs). */
  totalSpent: number;
  paid: number;
  outstanding: number;
  overdue: number;
  lastOrderAt: string | null;
}

/** GET /admin/customers/:id */
export interface CustomerProfile extends CustomerSummary {
  documents: (OrderDocument & { orderNumber: string })[];
  /** Other customers that share this phone or CNIC (merge candidates). */
  duplicates: Customer[];
}

/** Body of PATCH /admin/customers/:id */
export type CustomerUpdate = Pick<Customer, 'fullName' | 'phone' | 'cnic' | 'city' | 'address' | 'tags'>;

/** A group of customers that look like the same person (GET /admin/customers/duplicates). */
export interface DuplicateGroup {
  key: string;
  matchedOn: 'phone' | 'cnic';
  customers: Customer[];
}
