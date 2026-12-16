import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { aboutSchema, faqsSchema, infoPageSchema } from './content.schema.js';
import * as content from './content.service.js';

export async function pages(_req: Request, res: Response): Promise<void> {
  res.json(await content.getPages());
}

export async function updateAbout(req: Request, res: Response): Promise<void> {
  const { body } = input(req, aboutSchema);
  res.json(await content.updateAbout(actorOf(req), body));
}

export async function updateFaqs(req: Request, res: Response): Promise<void> {
  const { body } = input(req, faqsSchema);
  res.json(await content.updateFaqs(actorOf(req), body));
}

export async function updateInfoPage(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, infoPageSchema);
  res.json(await content.updateInfoPage(actorOf(req), params.key, body));
}
