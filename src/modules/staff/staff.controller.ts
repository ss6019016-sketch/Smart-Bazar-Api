import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { createStaffSchema, staffIdSchema, updateStaffSchema } from './staff.schema.js';
import * as staff from './staff.service.js';

export async function options(_req: Request, res: Response): Promise<void> {
  res.json(await staff.options());
}

export async function list(_req: Request, res: Response): Promise<void> {
  res.json(await staff.list());
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = input(req, createStaffSchema);
  res.status(201).json(await staff.create(actorOf(req), body));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, updateStaffSchema);
  res.json(await staff.update(actorOf(req), params.staffId, body));
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const { params } = input(req, staffIdSchema);
  res.json(await staff.resetPassword(actorOf(req), params.staffId));
}
