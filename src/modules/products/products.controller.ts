import type { Request, Response } from 'express';
import { actorOf, assertCan } from '../../middlewares/auth.js';
import { input, toValidationError } from '../../middlewares/validate.js';
import { parseCsv } from '../../utils/csv.js';
import { sendCsv } from '../../utils/respond.js';
import {
  bulkProductsSchema,
  createProductSchema,
  importProductsSchema,
  type ImportRowInput,
  listProductsSchema,
  productIdSchema,
  updateProductSchema,
} from './products.schema.js';
import * as products from './products.service.js';

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listProductsSchema);
  res.json(await products.list(query));
}

/** GET /admin/products/export (JSON, or CSV with ?format=csv). */
export async function exportAll(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listProductsSchema);
  const rows = await products.exportAll(query);
  if (query.format !== 'csv') {
    res.json(rows);
    return;
  }
  sendCsv(res, 'products', rows, [
    { header: 'sku', value: (p) => p.sku },
    { header: 'name', value: (p) => p.name },
    { header: 'brand', value: (p) => p.brand },
    { header: 'categorySlug', value: (p) => p.categorySlug },
    { header: 'price', value: (p) => p.price },
    { header: 'advance', value: (p) => p.installmentPlans[0]?.advance ?? 0 },
    { header: 'stockQuantity', value: (p) => p.stockQuantity },
    { header: 'isActive', value: (p) => p.isActive },
  ]);
}

export async function get(req: Request, res: Response): Promise<void> {
  const { params } = input(req, productIdSchema);
  res.json(await products.get(params.productId));
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = input(req, createProductSchema);
  res.status(201).json(await products.create(actorOf(req), body));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, updateProductSchema);
  res.json(await products.update(actorOf(req), params.productId, body));
}

export async function duplicate(req: Request, res: Response): Promise<void> {
  const { params } = input(req, productIdSchema);
  res.status(201).json(await products.duplicate(actorOf(req), params.productId));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { params } = input(req, productIdSchema);
  await products.remove(actorOf(req), params.productId);
  res.status(204).end();
}

export async function bulk(req: Request, res: Response): Promise<void> {
  const { body } = input(req, bulkProductsSchema);
  const actor = actorOf(req);
  assertCan(actor, body.action === 'delete' ? 'products.delete' : 'products.edit');
  res.json(await products.bulk(actor, body));
}

export async function importRows(req: Request, res: Response): Promise<void> {
  const { body } = input(req, importProductsSchema);
  let rows: ImportRowInput[] = body.rows ?? [];
  if (body.csv !== undefined) {
    const parsed = importProductsSchema.importRow.array().safeParse(parseCsv(body.csv));
    if (!parsed.success) throw toValidationError(parsed.error, 'csv');
    rows = parsed.data;
  }
  res.json(await products.importRows(actorOf(req), rows));
}
