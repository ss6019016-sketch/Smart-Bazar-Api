import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './staff.controller.js';
import { createStaffSchema, staffIdSchema, updateStaffSchema } from './staff.schema.js';

/** Mounted at /admin/staff (behind `authenticate`). */
export const staffRoutes = Router();

staffRoutes.get('/options', controller.options);
staffRoutes.get('/', authorize('staff.manage'), controller.list);
staffRoutes.post('/', authorize('staff.manage'), validate(createStaffSchema), controller.create);
staffRoutes.patch('/:staffId', authorize('staff.manage'), validate(updateStaffSchema), controller.update);
staffRoutes.post(
  '/:staffId/reset-password',
  authorize('staff.manage'),
  validate(staffIdSchema),
  controller.resetPassword,
);
