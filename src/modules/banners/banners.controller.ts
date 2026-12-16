import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { bannerIdSchema, createBannerSchema, reorderBannersSchema, updateBannerSchema } from './banners.schema.js';
import * as banners from './banners.service.js';

export async function list(_req: Request, res: Response): Promise<void> {
  res.json(await banners.list());
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = input(req, createBannerSchema);
  res.status(201).json(await banners.save(actorOf(req), null, body));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, updateBannerSchema);
  res.json(await banners.save(actorOf(req), params.bannerId, body));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { params } = input(req, bannerIdSchema);
  await banners.remove(actorOf(req), params.bannerId);
  res.status(204).end();
}

export async function reorder(req: Request, res: Response): Promise<void> {
  const { body } = input(req, reorderBannersSchema);
  res.json(await banners.reorder(actorOf(req), body.ids));
}
