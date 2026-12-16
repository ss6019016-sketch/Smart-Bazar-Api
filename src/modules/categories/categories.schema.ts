import { z } from 'zod';
import { idParam } from '../../utils/zod.js';

const text = (max: number) => z.string().trim().max(max);

export const categoryInput = z.object({
  name: text(100).min(1, 'Category name is required.'),
  slug: text(100).default(''),
  shortName: text(60).default(''),
  description: text(1000).default(''),
  image: text(2000).default(''),
  featuredBrands: z.array(text(80)).max(30).default([]),
  isHot: z.boolean().optional().default(false),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
  parentId: z.string().max(100).nullable().default(null),
  showOnHome: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export const categoryIdSchema = { params: idParam('categoryId') };
export const createCategorySchema = { body: categoryInput };
export const updateCategorySchema = { params: idParam('categoryId'), body: categoryInput };
export const reorderSchema = { body: z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(500) }) };
