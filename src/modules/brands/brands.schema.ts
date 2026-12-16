import { z } from 'zod';
import { idParam } from '../../utils/zod.js';

export const brandInput = z.object({
  name: z.string().trim().min(1, 'Brand name is required.').max(80),
  slug: z.string().trim().max(80).default(''),
  logo: z.string().trim().max(2000).default(''),
  isActive: z.boolean().default(true),
});

export const brandIdSchema = { params: idParam('brandId') };
export const createBrandSchema = { body: brandInput };
export const updateBrandSchema = { params: idParam('brandId'), body: brandInput };
