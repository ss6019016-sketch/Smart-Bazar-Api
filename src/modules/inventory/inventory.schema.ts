import { z } from 'zod';
import { STOCK_MOVEMENT_REASONS } from '../../contracts/index.js';
import { dateKey, optionalQuery, pageQuery } from '../../utils/zod.js';

const IN_REASONS = ['PURCHASE', 'RETURN', 'OPENING', 'CORRECTION'];
const OUT_REASONS = ['DAMAGE', 'CORRECTION'];

export const adjustStockSchema = {
  body: z
    .object({
      productId: z.string().min(1).max(100),
      direction: z.enum(['IN', 'OUT']),
      quantity: z
        .number()
        .int('Quantity must be a whole number above 0.')
        .min(1, 'Quantity must be a whole number above 0.')
        .max(100_000),
      reason: z.enum(STOCK_MOVEMENT_REASONS),
      note: z.string().trim().max(500).default(''),
    })
    .superRefine((body, ctx) => {
      const allowed = body.direction === 'IN' ? IN_REASONS : OUT_REASONS;
      if (!allowed.includes(body.reason)) {
        ctx.addIssue({
          code: 'custom',
          path: ['reason'],
          message: `Choose a reason for stock ${body.direction === 'IN' ? 'coming in' : 'going out'}.`,
        });
      }
      if (body.reason === 'CORRECTION' && !body.note) {
        ctx.addIssue({ code: 'custom', path: ['note'], message: 'Add a note explaining the correction.' });
      }
    }),
};

export const movementsSchema = {
  query: pageQuery.extend({
    productId: optionalQuery(z.string().max(100)),
    from: optionalQuery(dateKey()),
    to: optionalQuery(dateKey()),
  }),
};
