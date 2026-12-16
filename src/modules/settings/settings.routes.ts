import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './settings.controller.js';
import { updateSettingsSchema } from './settings.schema.js';

/** GET /settings (public). */
export const publicSettingsRoutes = Router();
publicSettingsRoutes.get('/', controller.get);

/** PUT /admin/settings. */
export const adminSettingsRoutes = Router();
adminSettingsRoutes.get('/', authorize('settings.manage'), controller.get);
adminSettingsRoutes.put('/', authorize('settings.manage'), validate(updateSettingsSchema), controller.update);
