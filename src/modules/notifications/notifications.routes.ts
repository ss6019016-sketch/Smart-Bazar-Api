import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import * as controller from './notifications.controller.js';
import { listNotificationsSchema, markReadSchema } from './notifications.schema.js';

/** /admin/notifications (any signed-in staff member). */
export const notificationRoutes = Router();
notificationRoutes.get('/', validate(listNotificationsSchema), controller.list);
notificationRoutes.post('/read', validate(markReadSchema), controller.markRead);
