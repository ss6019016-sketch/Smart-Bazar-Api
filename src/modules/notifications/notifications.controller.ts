import type { Request, Response } from 'express';
import { input } from '../../middlewares/validate.js';
import { listNotificationsSchema, markReadSchema } from './notifications.schema.js';
import * as notifications from './notifications.service.js';

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listNotificationsSchema);
  res.json(await notifications.list(query));
}

export async function markRead(req: Request, res: Response): Promise<void> {
  const { body } = input(req, markReadSchema);
  res.json(await notifications.markRead('all' in body ? 'all' : body.ids));
}
