import { z } from 'zod';
import { BANNER_PLACEMENTS } from '../../contracts/index.js';
import { optionalQuery, queryBool, queryInt, queryList } from '../../utils/zod.js';

export const productListSchema = {
  query: z.object({
    category: optionalQuery(z.string().trim().max(100)),
    brands: optionalQuery(queryList),
    minPrice: optionalQuery(queryInt(0)),
    maxPrice: optionalQuery(queryInt(0)),
    search: optionalQuery(z.string().trim().max(100)),
    inStock: optionalQuery(queryBool),
    tag: optionalQuery(z.string().trim().max(40)),
    sort: optionalQuery(z.enum(['popular', 'newest', 'price-asc', 'price-desc', 'monthly-asc'])),
    page: optionalQuery(queryInt(1)),
    pageSize: optionalQuery(queryInt(1).max(100)),
  }),
};

export const slugSchema = { params: z.object({ slug: z.string().trim().min(1).max(200) }) };

export const relatedSchema = {
  params: slugSchema.params,
  query: z.object({ limit: optionalQuery(queryInt(1).max(24)) }),
};

export const suggestionsSchema = {
  query: z.object({ q: z.string().trim().max(100).default(''), limit: optionalQuery(queryInt(1).max(20)) }),
};

export const bannersSchema = {
  query: z.object({ placement: z.enum(BANNER_PLACEMENTS).default('hero') }),
};
