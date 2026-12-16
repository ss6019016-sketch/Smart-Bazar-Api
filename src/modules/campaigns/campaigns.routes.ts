import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './campaigns.controller.js';
import { campaignIdSchema, createCampaignSchema, updateCampaignSchema } from './campaigns.schema.js';

/** /admin/campaigns (deals) */
export const campaignRoutes = Router();
campaignRoutes.get('/', authorize('products.view'), controller.list);
campaignRoutes.post('/', authorize('catalog.manage'), validate(createCampaignSchema), controller.create);
campaignRoutes.put('/:campaignId', authorize('catalog.manage'), validate(updateCampaignSchema), controller.update);
campaignRoutes.delete('/:campaignId', authorize('catalog.manage'), validate(campaignIdSchema), controller.remove);
