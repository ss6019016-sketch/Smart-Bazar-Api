import { Router } from 'express';
import multer from 'multer';
import { env } from '../../config/env.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './uploads.controller.js';
import { fromUrlSchema } from './uploads.schema.js';

// Vercel refuses request bodies over 4.5 MB, so the limit never goes above 4 MB there.
const maxMb = process.env.VERCEL ? Math.min(env.UPLOAD_MAX_MB, 4) : env.UPLOAD_MAX_MB;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
});

/**
 * POST /admin/uploads (multipart, field "file"). Any signed-in staff member for images;
 * `?purpose=document` (private CNIC/document storage) needs orders.verify.
 */
export const uploadRoutes = Router();
uploadRoutes.post('/', upload.single('file'), controller.upload);
/** POST /admin/uploads/from-url: the bytes of a public picture. Nothing is stored here. */
uploadRoutes.post('/from-url', validate(fromUrlSchema), controller.fromUrl);
