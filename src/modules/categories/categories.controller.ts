import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { categoryIdSchema, createCategorySchema, reorderSchema, updateCategorySchema } from './categories.schema.js';
import * as categories from './categories.service.js';

export async function list(_req: Request, res: Response): Promise<void> {
  res.json(await categories.list());
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = input(req, createCategorySchema);
  res.status(201).json(await categories.save(actorOf(req), null, body));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, updateCategorySchema);
  res.json(await categories.save(actorOf(req), params.categoryId, body));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { params } = input(req, categoryIdSchema);
  await categories.remove(actorOf(req), params.categoryId);
  res.status(204).end();
}

export async function reorder(req: Request, res: Response): Promise<void> {
  const { body } = input(req, reorderSchema);
  res.json(await categories.reorder(actorOf(req), body.ids));
}
