import { z } from 'zod';
import { CNIC_PATTERN, PK_MOBILE_PATTERN, normaliseCnic, normalisePhone } from './text.js';

/** Common Zod pieces for request schemas. Query values arrive as strings and are coerced here. */

export const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export const dateKey = (message = 'Use a date in the format YYYY-MM-DD.') =>
  z
    .string()
    .regex(DATE_KEY, message)
    .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()), message);

export const isoDateTime = z.iso.datetime({ offset: true, message: 'Use an ISO 8601 date-time.' });

export const money = (label = 'Amount') =>
  z
    .number({ message: `${label} must be a number.` })
    .int(`${label} must be in whole rupees.`)
    .min(0, `${label} cannot be negative.`);

export const trimmed = (max = 500) => z.string().trim().max(max, `Keep it under ${max} characters.`);

/** Pakistani mobile: accepts 0300-1234567, +92 300 1234567 ...; output 03XXXXXXXXX. */
export const pkMobile = (message = 'Enter a valid mobile number like 03001234567.') =>
  z
    .string()
    .transform(normalisePhone)
    .refine((value) => PK_MOBILE_PATTERN.test(value), message);

/** CNIC: 13 digits with or without dashes; output 12345-1234567-1. */
export const cnic = (message = 'CNIC must have 13 digits, like 35202-1234567-1.') =>
  z
    .string()
    .transform(normaliseCnic)
    .refine((value) => CNIC_PATTERN.test(value), message);

/** Query booleans: "true" / "false" / "1" / "0". */
export const queryBool = z.enum(['true', 'false', '1', '0']).transform((value) => value === 'true' || value === '1');

export const queryInt = (min = 0) => z.coerce.number().int().min(min);

/** Comma list (`a,b,c`) -> string[] (repeated params are accepted too). */
export const queryList = z.union([z.string(), z.array(z.string())]).transform((value) =>
  (Array.isArray(value) ? value.join(',') : value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);

/** `sort=field:dir` (the frontend's toParams format). */
export const sortParam = z
  .string()
  .regex(/^[A-Za-z.]+:(asc|desc)$/, 'Sort must look like field:asc or field:desc.')
  .transform((value) => {
    const [field, dir] = value.split(':') as [string, 'asc' | 'desc'];
    return { field, dir };
  });

/** Query of every paginated admin list: page, pageSize, sort, search. */
export const pageQuery = z.object({
  page: queryInt(1).default(1),
  pageSize: queryInt(1).max(500).default(20),
  sort: sortParam.optional(),
  search: z.string().trim().max(200).optional(),
});

export const idParam = (name: string) => z.object({ [name]: z.string().trim().min(1).max(100) });

/** Empty strings in query params count as "not set". */
export function optionalQuery<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
}
