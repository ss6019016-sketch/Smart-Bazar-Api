import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './activity.controller.js';
import { listActivitySchema } from './activity.schema.js';

/** /admin/activity */
export const activityRoutes = Router();
activityRoutes.use(authorize('activity.view'));
activityRoutes.get('/', validate(listActivitySchema), controller.list);
activityRoutes.get('/export', validate(listActivitySchema), controller.exportAll);
