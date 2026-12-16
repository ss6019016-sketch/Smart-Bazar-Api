import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './insights.controller.js';
import { dashboardSchema, reportSchema, searchSchema } from './insights.schema.js';

/** Mounted at /admin. */
export const insightsRoutes = Router();
insightsRoutes.get('/dashboard', authorize('dashboard.view'), validate(dashboardSchema), controller.dashboard);
insightsRoutes.get('/reports/:type', authorize('reports.view'), validate(reportSchema), controller.report);
// Any signed-in role; results are filtered by what the role may see.
insightsRoutes.get('/search', validate(searchSchema), controller.search);
