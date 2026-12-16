import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './brands.controller.js';
import { brandIdSchema, createBrandSchema, updateBrandSchema } from './brands.schema.js';

/** /admin/brands */
export const brandRoutes = Router();
brandRoutes.get('/', controller.list);
brandRoutes.post('/', authorize('catalog.manage'), validate(createBrandSchema), controller.create);
brandRoutes.put('/:brandId', authorize('catalog.manage'), validate(updateBrandSchema), controller.update);
brandRoutes.delete('/:brandId', authorize('catalog.manage'), validate(brandIdSchema), controller.remove);
