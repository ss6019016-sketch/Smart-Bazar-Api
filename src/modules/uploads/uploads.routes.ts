import { Router } from 'express';
import multer from 'multer';
import { env } from '../../config/env.js';
import * as controller from './uploads.controller.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.UPLOAD_MAX_MB * 1024 * 1024, files: 1 },
});

/** POST /admin/uploads (multipart, field "file"). Any signed-in staff member. */
export const uploadRoutes = Router();
uploadRoutes.post('/', upload.single('file'), controller.upload);
