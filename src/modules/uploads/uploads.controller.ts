import type { Request, Response } from 'express';
import { actorOf, assertCan } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { fail } from '../../utils/http-error.js';
import { fetchRemoteImage } from './remote-image.js';
import { fromUrlSchema } from './uploads.schema.js';
import * as uploads from './uploads.service.js';

export async function upload(req: Request, res: Response): Promise<void> {
  const purpose = req.query['purpose'] === 'document' ? 'document' : 'image';
  if (purpose === 'document') assertCan(actorOf(req), 'orders.verify');
  const file = req.file ?? fail(422, 'Choose a file to upload (form field "file").');
  res.status(201).json(await uploads.store(file.buffer, purpose));
}

/** Hands the picture behind a link to the admin panel, which resizes it and uploads it like a chosen file. */
export async function fromUrl(req: Request, res: Response): Promise<void> {
  const { url } = input(req, fromUrlSchema).body;
  const image = await fetchRemoteImage(url);
  res.set('Cache-Control', 'no-store').type(image.type).send(image.bytes);
}
