import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './banners.controller.js';
import { bannerIdSchema, createBannerSchema, reorderBannersSchema, updateBannerSchema } from './banners.schema.js';

/** /admin/banners */
export const bannerRoutes = Router();
bannerRoutes.get('/', authorize('products.view'), controller.list);
bannerRoutes.post('/', authorize('catalog.manage'), validate(createBannerSchema), controller.create);
bannerRoutes.put('/order', authorize('catalog.manage'), validate(reorderBannersSchema), controller.reorder);
bannerRoutes.put('/:bannerId', authorize('catalog.manage'), validate(updateBannerSchema), controller.update);
bannerRoutes.delete('/:bannerId', authorize('catalog.manage'), validate(bannerIdSchema), controller.remove);
