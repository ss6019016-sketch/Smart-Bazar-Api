import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { brandIdSchema, createBrandSchema, updateBrandSchema } from './brands.schema.js';
import * as brands from './brands.service.js';

export async function list(_req: Request, res: Response): Promise<void> {
  res.json(await brands.list());
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = input(req, createBrandSchema);
  res.status(201).json(await brands.save(actorOf(req), null, body));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, updateBrandSchema);
  res.json(await brands.save(actorOf(req), params.brandId, body));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { params } = input(req, brandIdSchema);
  await brands.remove(actorOf(req), params.brandId);
  res.status(204).end();
}
