import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { CONTACT_STATUSES } from '../../contracts/index.js';
import { actorOf, authorize } from '../../middlewares/auth.js';
import { input, validate } from '../../middlewares/validate.js';
import { optionalQuery, pageQuery } from '../../utils/zod.js';
import * as contact from './contact.service.js';

const listSchema = { query: pageQuery.extend({ status: optionalQuery(z.enum(CONTACT_STATUSES)) }) };
const updateSchema = {
  params: z.object({ id: z.string().min(1).max(100) }),
  body: z.object({
    status: z.enum(CONTACT_STATUSES, { message: 'Choose a status.' }),
    internalNote: z.string().trim().max(2000).default(''),
  }),
};

async function list(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listSchema);
  res.json(await contact.list(query));
}

async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, updateSchema);
  res.json(await contact.update(actorOf(req), params.id, body));
}

/** /admin/contact-messages: the inbox of the website contact form (content.manage). */
export const contactAdminRoutes = Router();
contactAdminRoutes.get('/', authorize('content.manage'), validate(listSchema), list);
contactAdminRoutes.patch('/:id', authorize('content.manage'), validate(updateSchema), update);
