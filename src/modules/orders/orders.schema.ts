import { z } from 'zod';
import {
  CALL_OUTCOMES,
  DOCUMENT_KINDS,
  ORDER_SOURCES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
} from '../../contracts/index.js';
import { isValidPrivateRef } from '../uploads/uploads.service.js';
import { cnic, dateKey, optionalQuery, pageQuery, pkMobile, queryInt } from '../../utils/zod.js';

const orderNumber = z.string().trim().toUpperCase().min(1, 'Enter the order number.').max(30);

/** Track Order: the exact SB-YYMMDD-XXXX format. */
const strictOrderNumber = orderNumber.regex(/^SB-\d{6}-\d{4}$/, 'Enter the order number like SB-261215-4821.');

/** Checkout customer. CNIC is optional on the website, but must be 13 digits when given. */
const customer = z.object({
  fullName: z.string().trim().min(3, 'Please enter the full name.').max(100),
  phone: pkMobile(),
  cnic: z.union([z.literal(''), cnic()]).optional(),
  city: z.string().trim().min(2, 'Please choose your city.').max(60),
  address: z.string().trim().min(10, 'Please enter the complete address (at least 10 characters).').max(300),
  notes: z.string().trim().max(500).optional(),
});

/** Only ids, tenure and advance come from the client: prices and plans are read from the database. */
const items = z
  .array(
    z.object({
      productId: z.string().min(1).max(100),
      quantity: z
        .number()
        .int('Quantity must be a whole number.')
        .min(1, 'Quantity must be at least 1.')
        .max(10, 'At most 10 of one product per order.'),
      tenureMonths: z.number().int().min(1).max(60),
      advance: z.number().int('The advance must be in whole rupees.').min(0, 'The advance cannot be negative.'),
    }),
  )
  .min(1, 'The order has no products.')
  .max(20, 'At most 20 products per order.');

export const createOrderBody = z.object({ customer, items });

export const placeOrderSchema = { body: createOrderBody };

export const adminCreateOrderSchema = {
  body: createOrderBody.extend({
    source: z.enum(ORDER_SOURCES),
    assignedTo: z.string().max(100).nullable().default(null),
  }),
};

export const orderNumberParams = z.object({ orderNumber });

export const publicOrderSchema = { params: orderNumberParams };

export const trackOrderSchema = {
  body: z.object({ orderNumber: strictOrderNumber, phone: pkMobile() }),
};

export const orderListQuery = pageQuery.extend({
  status: optionalQuery(z.enum(ORDER_STATUSES)),
  city: optionalQuery(z.string().max(60)),
  category: optionalQuery(z.string().max(100)),
  tenure: optionalQuery(queryInt(1)),
  from: optionalQuery(dateKey()),
  to: optionalQuery(dateKey()),
  assignedTo: optionalQuery(z.string().max(100)),
  source: optionalQuery(z.enum(ORDER_SOURCES)),
  customerId: optionalQuery(z.string().max(100)),
  format: optionalQuery(z.enum(['json', 'csv'])),
});

export const listOrdersSchema = { query: orderListQuery };
export const orderSchema = { params: orderNumberParams };

export const statusChangeBody = z.object({
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(1000).default(''),
  reason: z.string().trim().max(1000).optional(),
  advancePayment: z
    .object({
      method: z.enum(PAYMENT_METHODS, { message: 'Choose a payment method.' }),
      receiptNo: z.string().trim().max(40).default(''),
    })
    .optional(),
});

export const statusChangeSchema = { params: orderNumberParams, body: statusChangeBody };

export const bulkStatusSchema = {
  body: statusChangeBody.extend({ orderNumbers: z.array(orderNumber).min(1, 'Choose at least one order.').max(200) }),
};

export const bulkAssignSchema = {
  body: z.object({
    orderNumbers: z.array(orderNumber).min(1, 'Choose at least one order.').max(500),
    staffId: z.string().max(100).nullable(),
  }),
};

const checks = z.object({
  cnicFront: z.boolean(),
  cnicBack: z.boolean(),
  cnicValid: z.boolean(),
  phoneVerified: z.boolean(),
  addressVerified: z.boolean(),
  reference: z.boolean(),
  incomeProof: z.boolean(),
});

export const verificationSchema = {
  params: orderNumberParams,
  body: z.object({
    checks,
    reference: z
      .object({
        name: z.string().trim().max(100),
        phone: z.union([z.literal(''), pkMobile('Reference phone must be a mobile number like 03001234567.')]),
        relation: z.string().trim().max(60),
        cnic: z.union([z.literal(''), cnic()]),
      })
      .nullable(),
  }),
};

export const callLogSchema = {
  params: orderNumberParams,
  body: z.object({ outcome: z.enum(CALL_OUTCOMES), notes: z.string().trim().max(1000).default('') }),
};

export const documentSchema = {
  params: orderNumberParams,
  body: z.object({
    kind: z.enum(DOCUMENT_KINDS),
    name: z.string().trim().min(1).max(200),
    // A private reference from POST /admin/uploads?purpose=document, or (older documents) an https link.
    url: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .refine((url) => isValidPrivateRef(url) || /^https?:\/\//.test(url), 'Upload the document first.'),
  }),
};

export const documentIdSchema = {
  params: orderNumberParams.extend({ documentId: z.string().min(1).max(100) }),
};

export const noteSchema = {
  params: orderNumberParams,
  body: z.object({ text: z.string().trim().min(1, 'Write a note first.').max(2000) }),
};
