import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './products.controller.js';
import {
  bulkProductsSchema,
  createProductSchema,
  importProductsSchema,
  listProductsSchema,
  productIdSchema,
  updateProductSchema,
} from './products.schema.js';

/** /admin/products */
export const productRoutes = Router();

productRoutes.get('/', authorize('products.view'), validate(listProductsSchema), controller.list);
productRoutes.get('/export', authorize('products.view'), validate(listProductsSchema), controller.exportAll);
productRoutes.post('/', authorize('products.edit'), validate(createProductSchema), controller.create);
productRoutes.post('/bulk', authorize('products.view'), validate(bulkProductsSchema), controller.bulk);
productRoutes.post('/import', authorize('products.edit'), validate(importProductsSchema), controller.importRows);
productRoutes.get('/:productId', authorize('products.view'), validate(productIdSchema), controller.get);
productRoutes.put('/:productId', authorize('products.edit'), validate(updateProductSchema), controller.update);
productRoutes.delete('/:productId', authorize('products.delete'), validate(productIdSchema), controller.remove);
productRoutes.post(
  '/:productId/duplicate',
  authorize('products.edit'),
  validate(productIdSchema),
  controller.duplicate,
);
