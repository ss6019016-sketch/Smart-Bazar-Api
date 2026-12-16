import { z } from 'zod';
import { REPORT_TYPES } from '../../contracts/index.js';
import { daysBetween } from '../../utils/dates.js';
import { dateKey, optionalQuery } from '../../utils/zod.js';

export const dateRange = z
  .object({ from: dateKey('Choose a valid date range.'), to: dateKey('Choose a valid date range.') })
  .refine((r) => r.from <= r.to, { message: 'Choose a valid date range.', path: ['to'] })
  .refine((r) => daysBetween(r.from, r.to) <= 731, {
    message: 'Choose a date range of two years or less.',
    path: ['to'],
  });

export const dashboardSchema = { query: dateRange };

export const reportSchema = {
  params: z.object({ type: z.enum(REPORT_TYPES, { message: 'Unknown report.' }) }),
  query: z.intersection(dateRange, z.object({ format: optionalQuery(z.enum(['json', 'csv'])) })),
};

export const searchSchema = { query: z.object({ q: z.string().trim().max(100).default('') }) };
