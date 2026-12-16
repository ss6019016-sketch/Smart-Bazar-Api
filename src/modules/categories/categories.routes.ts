import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './categories.controller.js';
import { categoryIdSchema, createCategorySchema, reorderSchema, updateCategorySchema } from './categories.schema.js';

/** /admin/categories (listing: any signed-in staff member; changes: catalog.manage). */
export const categoryRoutes = Router();
categoryRoutes.get('/', controller.list);
categoryRoutes.post('/', authorize('catalog.manage'), validate(createCategorySchema), controller.create);
categoryRoutes.put('/order', authorize('catalog.manage'), validate(reorderSchema), controller.reorder);
categoryRoutes.put('/:categoryId', authorize('catalog.manage'), validate(updateCategorySchema), controller.update);
categoryRoutes.delete('/:categoryId', authorize('catalog.manage'), validate(categoryIdSchema), controller.remove);
