import { z } from 'zod';
import { pkMobile } from '../../utils/zod.js';

export const contactSchema = {
  body: z.object({
    name: z.string().trim().min(3, 'Please enter your name.').max(100),
    phone: pkMobile(),
    email: z
      .union([z.literal(''), z.email('Enter a valid email address.')])
      .optional()
      .default(''),
    subject: z.string().trim().min(2, 'Please add a subject.').max(150),
    message: z.string().trim().min(10, 'Please write a little more (at least 10 characters).').max(3000),
  }),
};
