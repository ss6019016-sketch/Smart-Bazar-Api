import { z } from 'zod';
import { INSTALLMENT_STATUSES, PAYMENT_METHODS } from '../../contracts/index.js';
import { dateKey, idParam, optionalQuery, pageQuery } from '../../utils/zod.js';

export const installmentListQuery = pageQuery.extend({
  view: optionalQuery(z.enum(['DUE_TODAY', 'THIS_WEEK', ...INSTALLMENT_STATUSES])),
  assignedTo: optionalQuery(z.string().max(100)),
  customerId: optionalQuery(z.string().max(100)),
});

export const listInstallmentsSchema = { query: installmentListQuery };

export const recordPaymentSchema = {
  body: z.object({
    installmentId: z.string().min(1).max(100),
    amount: z
      .number({ message: 'Enter an amount in whole rupees above 0.' })
      .int('Enter an amount in whole rupees above 0.')
      .min(1, 'Enter an amount in whole rupees above 0.')
      .max(100_000_000),
    method: z.enum(PAYMENT_METHODS, { message: 'Choose a payment method.' }),
    date: dateKey('Choose the payment date.'),
    receiptNo: z.string().trim().max(40).default(''),
    note: z.string().trim().max(500).default(''),
    applyLateFee: z.boolean().default(false),
  }),
};

export const followUpSchema = {
  params: idParam('installmentId'),
  body: z.object({
    note: z.string().trim().min(1, 'Write what the customer said.').max(1000),
    promiseToPay: dateKey().nullable().default(null),
  }),
};

export const paymentIdSchema = { params: idParam('paymentId') };
export const customerLedgerSchema = { params: idParam('customerId') };

export const recordRefundSchema = {
  params: z.object({ orderNumber: z.string().trim().toUpperCase().min(1).max(30) }),
  body: z.object({
    amount: z
      .number({ message: 'Enter an amount in whole rupees above 0.' })
      .int('Enter an amount in whole rupees above 0.')
      .min(1, 'Enter an amount in whole rupees above 0.')
      .max(100_000_000),
    method: z.enum(PAYMENT_METHODS, { message: 'Choose how the money was given back.' }),
    date: dateKey('Choose the refund date.'),
    receiptNo: z.string().trim().max(40).default(''),
    reason: z.string().trim().min(3, 'Write why the money is given back.').max(500),
  }),
};
