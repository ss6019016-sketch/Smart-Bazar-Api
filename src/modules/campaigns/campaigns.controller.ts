import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { campaignIdSchema, createCampaignSchema, updateCampaignSchema } from './campaigns.schema.js';
import * as campaigns from './campaigns.service.js';

export async function list(_req: Request, res: Response): Promise<void> {
  res.json(await campaigns.list());
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = input(req, createCampaignSchema);
  res.status(201).json(await campaigns.save(actorOf(req), null, body));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, updateCampaignSchema);
  res.json(await campaigns.save(actorOf(req), params.campaignId, body));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { params } = input(req, campaignIdSchema);
  await campaigns.remove(actorOf(req), params.campaignId);
  res.status(204).end();
}
