import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { adjustStockSchema, movementsSchema } from './inventory.schema.js';
import * as inventory from './inventory.service.js';

export async function adjust(req: Request, res: Response): Promise<void> {
  const { body } = input(req, adjustStockSchema);
  res.json(await inventory.adjust(actorOf(req), body));
}

export async function movements(req: Request, res: Response): Promise<void> {
  const { query } = input(req, movementsSchema);
  res.json(await inventory.movements(query));
}

export async function lowStock(_req: Request, res: Response): Promise<void> {
  res.json(await inventory.lowStock());
}
