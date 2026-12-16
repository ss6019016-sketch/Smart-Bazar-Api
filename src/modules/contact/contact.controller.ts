import type { Request, Response } from 'express';
import { input } from '../../middlewares/validate.js';
import { contactSchema } from './contact.schema.js';
import * as contact from './contact.service.js';

export async function send(req: Request, res: Response): Promise<void> {
  const { body } = input(req, contactSchema);
  res.status(201).json(await contact.send(body, req.ip ?? ''));
}
