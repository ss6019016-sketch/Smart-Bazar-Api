import type { Request, Response } from 'express';
import { input } from '../../middlewares/validate.js';
import { bannersSchema, productListSchema, relatedSchema, slugSchema, suggestionsSchema } from './catalog.schema.js';
import * as catalog from './catalog.service.js';

export async function products(req: Request, res: Response): Promise<void> {
  const { query } = input(req, productListSchema);
  res.json(await catalog.listProducts(query));
}

export async function product(req: Request, res: Response): Promise<void> {
  const { params } = input(req, slugSchema);
  res.json(await catalog.productBySlug(params.slug));
}

export async function related(req: Request, res: Response): Promise<void> {
  const { params, query } = input(req, relatedSchema);
  res.json(await catalog.relatedProducts(params.slug, query.limit ?? 8));
}

export async function suggestions(req: Request, res: Response): Promise<void> {
  const { query } = input(req, suggestionsSchema);
  res.json(query.q.length < 2 ? [] : await catalog.suggestions(query.q, query.limit ?? 6));
}

export async function categories(_req: Request, res: Response): Promise<void> {
  res.json(await catalog.categories());
}

export async function category(req: Request, res: Response): Promise<void> {
  const { params } = input(req, slugSchema);
  res.json(await catalog.categoryBySlug(params.slug));
}

export async function banners(req: Request, res: Response): Promise<void> {
  const { query } = input(req, bannersSchema);
  res.json(await catalog.banners(query.placement));
}

export async function activeSale(_req: Request, res: Response): Promise<void> {
  res.json(await catalog.activeSale());
}
