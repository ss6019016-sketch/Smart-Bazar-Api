import { z } from 'zod';
import { STRONG_PASSWORD_PATTERN } from '../../utils/text.js';
import { pkMobile } from '../../utils/zod.js';

export const strongPassword = z
  .string()
  .regex(STRONG_PASSWORD_PATTERN, 'Use at least 8 characters with a capital letter and a number.')
  .max(128, 'Use at most 128 characters.');

export const loginSchema = {
  body: z.object({
    email: z.string().trim().toLowerCase().min(1, 'Enter your email.').max(200),
    password: z.string().min(1, 'Enter your password.').max(200),
    remember: z.boolean().default(false),
  }),
};

export const refreshSchema = {
  body: z.object({ refreshToken: z.string().min(20, 'Send the refresh token.').max(200) }),
};

export const logoutSchema = {
  body: z.object({ refreshToken: z.string().max(200).optional() }).default({}),
};

export const profileSchema = {
  body: z.object({
    name: z.string().trim().min(3, 'Enter your full name.').max(100),
    phone: z.union([z.literal(''), pkMobile()]).default(''),
    avatar: z.string().trim().max(2000).default(''),
  }),
};

export const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(200),
    newPassword: strongPassword,
  }),
};
