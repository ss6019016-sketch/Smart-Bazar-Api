import { z } from 'zod';

export const fromUrlSchema = {
  body: z.object({
    url: z
      .string()
      .trim()
      .max(4000, 'This link is too long. Open the picture itself and copy its address.')
      .refine((value) => /^https?:\/\//i.test(value) && URL.canParse(value), 'Paste a full link that starts with https://'),
  }),
};
