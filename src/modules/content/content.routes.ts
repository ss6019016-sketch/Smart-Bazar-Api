import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './content.controller.js';
import { aboutSchema, faqsSchema, infoPageSchema } from './content.schema.js';

/** GET /pages (public). */
export const publicContentRoutes = Router();
publicContentRoutes.get('/', controller.pages);

/** /admin/pages/... */
export const adminContentRoutes = Router();
adminContentRoutes.use(authorize('content.manage'));
adminContentRoutes.get('/', controller.pages);
adminContentRoutes.put('/about', validate(aboutSchema), controller.updateAbout);
adminContentRoutes.put('/faqs', validate(faqsSchema), controller.updateFaqs);
adminContentRoutes.put('/info/:key', validate(infoPageSchema), controller.updateInfoPage);
