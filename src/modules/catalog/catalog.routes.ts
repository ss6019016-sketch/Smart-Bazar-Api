import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import * as controller from './catalog.controller.js';
import { bannersSchema, productListSchema, relatedSchema, slugSchema, suggestionsSchema } from './catalog.schema.js';

/** Public storefront catalog (no token). */
export const catalogRoutes = Router();

catalogRoutes.get('/products', validate(productListSchema), controller.products);
catalogRoutes.get('/products/suggestions', validate(suggestionsSchema), controller.suggestions);
catalogRoutes.get('/products/:slug', validate(slugSchema), controller.product);
catalogRoutes.get('/products/:slug/related', validate(relatedSchema), controller.related);
catalogRoutes.get('/categories', controller.categories);
catalogRoutes.get('/categories/:slug', validate(slugSchema), controller.category);
catalogRoutes.get('/banners', validate(bannersSchema), controller.banners);
catalogRoutes.get('/campaigns/active', controller.activeSale);
