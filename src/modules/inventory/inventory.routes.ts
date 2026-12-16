import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './inventory.controller.js';
import { adjustStockSchema, movementsSchema } from './inventory.schema.js';

/** /admin/inventory */
export const inventoryRoutes = Router();
inventoryRoutes.post('/adjustments', authorize('inventory.manage'), validate(adjustStockSchema), controller.adjust);
inventoryRoutes.get('/movements', authorize('products.view'), validate(movementsSchema), controller.movements);
inventoryRoutes.get('/low-stock', authorize('products.view'), controller.lowStock);
