import type { Request, Response } from 'express';
import { actorOf, assertCan } from '../../middlewares/auth.js';
import { fail } from '../../utils/http-error.js';
import * as uploads from './uploads.service.js';

export async function upload(req: Request, res: Response): Promise<void> {
  const purpose = req.query['purpose'] === 'document' ? 'document' : 'image';
  if (purpose === 'document') assertCan(actorOf(req), 'orders.verify');
  const file = req.file ?? fail(422, 'Choose a file to upload (form field "file").');
  res.status(201).json(await uploads.store(file.buffer, purpose));
}
