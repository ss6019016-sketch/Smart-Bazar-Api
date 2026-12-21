import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { roleCan } from '../../contracts/index.js';
import { actorOf } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import { prisma } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { isPrivateRef, openDocument } from './uploads.service.js';

const documentFileSchema = { params: z.object({ id: z.string().min(1).max(100) }) };

/**
 * GET /admin/documents/:id/file: streams a private order document (CNIC, income proof…) to staff who
 * may verify orders or view customers. Never cached, never sniffed, never run as a page.
 */
async function file(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  if (!roleCan(actor.role, 'orders.verify') && !roleCan(actor.role, 'customers.view')) {
    fail(403, 'You do not have permission to do this.');
  }
  const id = String(req.params['id']);
  const doc =
    (await prisma.document.findFirst({ where: { id, deletedAt: null }, select: { url: true } })) ??
    fail(404, 'Document not found');
  if (!isPrivateRef(doc.url)) fail(404, 'Document not found');
  const opened = (await openDocument(doc.url)) ?? fail(404, 'The file of this document could not be found.');
  res.setHeader('Content-Type', opened.contentType);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Content-Disposition', 'inline');
  await new Promise<void>((resolve, reject) => {
    opened.stream.on('error', reject);
    res.on('finish', resolve);
    opened.stream.pipe(res);
  });
}

export const documentRoutes = Router();
documentRoutes.get('/:id/file', validate(documentFileSchema), file);
