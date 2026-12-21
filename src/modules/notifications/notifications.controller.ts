import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { listNotificationsSchema, markReadSchema } from './notifications.schema.js';
import * as notifications from './notifications.service.js';

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listNotificationsSchema);
  res.json(await notifications.list(actorOf(req).role, query));
}

export async function markRead(req: Request, res: Response): Promise<void> {
  const { body } = input(req, markReadSchema);
  res.json(await notifications.markRead(actorOf(req).role, 'all' in body ? 'all' : body.ids));
}
