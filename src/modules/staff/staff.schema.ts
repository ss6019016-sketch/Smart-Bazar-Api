import { z } from 'zod';
import { ROLES } from '../../contracts/index.js';
import { EMAIL_PATTERN } from '../../utils/text.js';
import { idParam, pkMobile } from '../../utils/zod.js';
import { strongPassword } from '../auth/auth.schema.js';

const staffFields = {
  name: z.string().trim().min(3, 'Enter the full name.').max(100),
  email: z.string().trim().toLowerCase().regex(EMAIL_PATTERN, 'Enter a valid email address.').max(200),
  phone: z.union([z.literal(''), pkMobile()]).default(''),
  role: z.enum(ROLES, { message: 'Choose a role.' }),
};

export const staffIdParams = idParam('staffId');

export const createStaffSchema = {
  body: z.object({ ...staffFields, password: strongPassword }),
};

export const updateStaffSchema = {
  params: staffIdParams,
  body: z.object({ ...staffFields, isActive: z.boolean() }),
};

export const staffIdSchema = { params: staffIdParams };
