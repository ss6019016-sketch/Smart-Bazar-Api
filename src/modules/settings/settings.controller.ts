import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { updateSettingsSchema } from './settings.schema.js';
import * as settings from './settings.service.js';

export async function get(_req: Request, res: Response): Promise<void> {
  res.json(await settings.getSettings());
}

export async function update(req: Request, res: Response): Promise<void> {
  const { body } = input(req, updateSettingsSchema);
  res.json(await settings.updateSettings(actorOf(req), body));
}
