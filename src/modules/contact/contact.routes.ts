import { Router } from 'express';
import { formLimiter } from '../../middlewares/rate-limit.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './contact.controller.js';
import { contactSchema } from './contact.schema.js';

/** POST /contact (public). */
export const contactRoutes = Router();
contactRoutes.post('/', formLimiter, validate(contactSchema), controller.send);
