import { z } from 'zod';
import { PRODUCT_TAGS, STOCK_STATUSES } from '../../contracts/index.js';
import { idParam, optionalQuery, pageQuery, queryBool } from '../../utils/zod.js';

const text = (max: number) => z.string().trim().max(max);
const rupees = (label: string) =>
  z.number({ message: `${label} must be a number.` }).int(`${label} must be in whole rupees.`);

/** An installment plan as typed in the product form. The server recalculates `total`. */
const planInput = z.object({
  tenureMonths: z.number().int().min(1, 'Tenure must be at least 1 month.').max(60),
  advance: rupees('Advance').min(0, 'Advance cannot be negative.'),
  monthly: rupees('Monthly amount').min(1, 'Each plan needs a monthly amount above 0.'),
  total: z.number().optional(),
  isPopular: z.boolean().optional(),
});

/** Body of POST /admin/products and PUT /admin/products/:id (ProductInput). */
export const productInput = z
  .object({
    name: text(200).min(1, 'Name, brand and SKU are required.'),
    slug: text(200).default(''),
    sku: text(60).min(1, 'Name, brand and SKU are required.'),
    brand: text(80).min(1, 'Name, brand and SKU are required.'),
    categorySlug: text(100).min(1, 'Choose a valid category.'),
    shortDescription: text(500).default(''),
    description: text(10_000).default(''),
    highlights: z.array(text(300)).max(20).default([]),
    images: z
      .array(z.object({ src: text(2000).min(1), alt: text(300).default('') }))
      .min(1, 'Add at least one image.')
      .max(12),
    price: rupees('Price').min(1, 'Price must be more than 0.'),
    oldPrice: rupees('Old price').min(0).nullish(),
    installmentPlans: z.array(planInput).min(1, 'Add at least one installment plan.').max(12),
    specs: z
      .array(z.object({ group: text(100), items: z.array(z.object({ label: text(100), value: text(500) })).max(60) }))
      .max(30)
      .default([]),
    tags: z.array(z.enum(PRODUCT_TAGS)).max(PRODUCT_TAGS.length).default([]),
    warranty: text(200).default(''),
    stockQuantity: z.number().int().min(0, 'Stock cannot be negative.').max(1_000_000),
    lowStockThreshold: z.number().int().min(0, 'Stock cannot be negative.').max(100_000).default(5),
    isActive: z.boolean().default(true),
    seo: z
      .object({ title: text(200).default(''), description: text(500).default('') })
      .default({ title: '', description: '' }),
  })
  .superRefine((input, ctx) => {
    const tenures = input.installmentPlans.map((p) => p.tenureMonths);
    if (new Set(tenures).size !== tenures.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['installmentPlans'],
        message: 'Each tenure can only be used by one plan.',
      });
    }
    if (input.installmentPlans.some((plan) => plan.advance > input.price)) {
      ctx.addIssue({
        code: 'custom',
        path: ['installmentPlans'],
        message: 'Each plan needs an advance no higher than the price and a monthly amount above 0.',
      });
    }
  });

export type ProductInputBody = z.output<typeof productInput>;

export const productIdParams = idParam('productId');

export const listProductsSchema = {
  query: pageQuery.extend({
    category: optionalQuery(z.string().max(100)),
    brand: optionalQuery(z.string().max(80)),
    stock: optionalQuery(z.enum(STOCK_STATUSES)),
    active: optionalQuery(queryBool),
    format: optionalQuery(z.enum(['json', 'csv'])),
  }),
};

export const productIdSchema = { params: productIdParams };
export const createProductSchema = { body: productInput };
export const updateProductSchema = { params: productIdParams, body: productInput };

export const bulkProductsSchema = {
  body: z
    .object({
      ids: z.array(z.string().min(1).max(100)).min(1, 'Choose at least one product.').max(500),
      action: z.enum(['activate', 'deactivate', 'delete', 'category']),
      categorySlug: z.string().trim().max(100).optional(),
    })
    .refine((body) => body.action !== 'category' || Boolean(body.categorySlug), {
      message: 'Choose a valid category.',
      path: ['categorySlug'],
    }),
};

/** One import row (ProductImportRow). Numbers may arrive as strings from a CSV file. */
const importRow = z.object({
  sku: z.coerce.string().trim().max(60),
  name: z.coerce.string().trim().max(200),
  brand: z.coerce.string().trim().max(80),
  categorySlug: z.coerce.string().trim().max(100),
  price: z.coerce.number(),
  advance: z.coerce.number(),
  stockQuantity: z.coerce.number(),
  isActive: z.union([
    z.boolean(),
    z.string().transform((v) => !['false', '0', 'no', 'n', ''].includes(v.trim().toLowerCase())),
  ]),
});

export type ImportRowInput = z.output<typeof importRow>;

export const importProductsSchema = {
  body: z
    .object({
      rows: z.array(importRow).max(5000).optional(),
      /** Alternative to `rows`: the CSV text with a header row (sku,name,brand,categorySlug,price,advance,stockQuantity,isActive). */
      csv: z.string().max(5_000_000).optional(),
    })
    .refine((body) => body.rows !== undefined || body.csv !== undefined, {
      message: 'Send the rows (or the CSV text) to import.',
    }),
  importRow,
};
