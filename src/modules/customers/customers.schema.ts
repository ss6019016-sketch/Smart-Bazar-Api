import { z } from 'zod';
import { CUSTOMER_TAGS } from '../../contracts/index.js';
import { cnic, idParam, optionalQuery, pageQuery, pkMobile } from '../../utils/zod.js';

export const customerListQuery = pageQuery.extend({
  tag: optionalQuery(z.enum(CUSTOMER_TAGS)),
  city: optionalQuery(z.string().max(60)),
  format: optionalQuery(z.enum(['json', 'csv'])),
});

export const listCustomersSchema = { query: customerListQuery };
export const customerIdSchema = { params: idParam('customerId') };

export const updateCustomerSchema = {
  params: idParam('customerId'),
  body: z.object({
    fullName: z.string().trim().min(3, 'Enter the full name.').max(100),
    phone: pkMobile(),
    cnic: z.union([z.literal(''), cnic('CNIC must look like 35202-1234567-1.')]).default(''),
    city: z.string().trim().min(2).max(60),
    address: z.string().trim().max(300).default(''),
    tags: z.array(z.enum(CUSTOMER_TAGS)).max(CUSTOMER_TAGS.length).default([]),
  }),
};

export const customerNoteSchema = {
  params: idParam('customerId'),
  body: z.object({ text: z.string().trim().min(1, 'Write a note first.').max(2000) }),
};

export const mergeSchema = {
  params: idParam('customerId'),
  body: z.object({ sourceId: z.string().min(1).max(100) }),
};

export const lookupSchema = {
  query: z.object({ phone: z.string().max(30).default(''), cnic: z.string().max(20).default('') }),
};
