import path from 'node:path';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { env, isProduction, isTest } from './config/env.js';
import { logger } from './config/logger.js';
import { openApiDocument } from './docs/openapi.js';
import { authenticate } from './middlewares/auth.js';
import { errorHandler, notFoundHandler } from './middlewares/error-handler.js';
import { apiLimiter } from './middlewares/rate-limit.js';
import { activityRoutes } from './modules/activity/activity.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { bannerRoutes } from './modules/banners/banners.routes.js';
import { brandRoutes } from './modules/brands/brands.routes.js';
import { campaignRoutes } from './modules/campaigns/campaigns.routes.js';
import { catalogRoutes } from './modules/catalog/catalog.routes.js';
import { categoryRoutes } from './modules/categories/categories.routes.js';
import { contactRoutes } from './modules/contact/contact.routes.js';
import { adminContentRoutes, publicContentRoutes } from './modules/content/content.routes.js';
import { customerRoutes } from './modules/customers/customers.routes.js';
import { financeRoutes } from './modules/finance/finance.routes.js';
import { insightsRoutes } from './modules/insights/insights.routes.js';
import { inventoryRoutes } from './modules/inventory/inventory.routes.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import { adminOrderRoutes, publicOrderRoutes } from './modules/orders/orders.routes.js';
import { productRoutes } from './modules/products/products.routes.js';
import { adminSettingsRoutes, publicSettingsRoutes } from './modules/settings/settings.routes.js';
import { staffRoutes } from './modules/staff/staff.routes.js';
import { demoRoutes, health } from './modules/system/system.routes.js';
import { contactAdminRoutes } from './modules/contact/contact-admin.routes.js';
import { documentRoutes } from './modules/uploads/documents.routes.js';
import { uploadRoutes } from './modules/uploads/uploads.routes.js';

/** The API lives under /api (the frontend's apiBaseUrl). /api/v1 is kept as an alias. */
export const API_PREFIX = '/api';
export const API_PREFIX_V1 = '/api/v1';

/** The request path without its query string (used in the request log). */
morgan.token('path', (req) => (req as { originalUrl?: string }).originalUrl?.split('?')[0] ?? '');

/** Builds the Express application (no listening: server.ts and the tests do that). */

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  // Render, Railway and most hosts put one proxy in front: needed for correct client IPs in rate limits.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // The API serves JSON (and Swagger UI, which needs inline styles and scripts).
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: (origin, done) => done(null, !origin || env.CORS_ORIGINS.includes(origin)),
      credentials: false,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Order-Token'],
      exposedHeaders: ['Content-Disposition'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  if (!isTest) {
    // Path without the query string: searches and filters can hold phone or CNIC numbers.
    app.use(
      morgan(':method :path :status :res[content-length] - :response-time ms', {
        stream: { write: (line) => logger.info(line.trim()) },
      }),
    );
  }

  app.get('/health', health);
  app.get(`${API_PREFIX}/health`, health);
  app.get(`${API_PREFIX_V1}/health`, health);
  // API docs only outside production: in production they would hand anyone a map of every admin route.
  if (!isProduction) {
    app.get('/api/docs.json', (_req, res) => {
      res.json(openApiDocument);
    });
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument, { customSiteTitle: 'Smart Bazar API' }));
  }

  // Locally stored uploads (when Cloudinary is not configured). Never executed or sniffed by browsers.
  app.use(
    '/uploads',
    (_req, res, next) => {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      next();
    },
    express.static(path.resolve(env.UPLOAD_DIR), { index: false, dotfiles: 'deny', maxAge: '30d', immutable: true }),
  );

  const api = Router();
  api.use(apiLimiter);

  // Public storefront.
  api.use('/', catalogRoutes);
  api.use('/settings', publicSettingsRoutes);
  api.use('/pages', publicContentRoutes);
  api.use('/contact', contactRoutes);
  api.use('/orders', publicOrderRoutes);
  api.use('/auth', authRoutes);

  // Admin panel: every route needs a valid access token; authorize() checks the permission.
  const admin = Router();
  admin.use(authenticate);
  admin.use('/orders', adminOrderRoutes);
  admin.use('/customers', customerRoutes);
  admin.use('/products', productRoutes);
  admin.use('/categories', categoryRoutes);
  admin.use('/brands', brandRoutes);
  admin.use('/campaigns', campaignRoutes);
  admin.use('/banners', bannerRoutes);
  admin.use('/inventory', inventoryRoutes);
  admin.use('/settings', adminSettingsRoutes);
  admin.use('/pages', adminContentRoutes);
  admin.use('/staff', staffRoutes);
  admin.use('/activity', activityRoutes);
  admin.use('/notifications', notificationRoutes);
  admin.use('/uploads', uploadRoutes);
  admin.use('/documents', documentRoutes);
  admin.use('/contact-messages', contactAdminRoutes);
  admin.use('/demo', demoRoutes);
  admin.use('/', financeRoutes);
  admin.use('/', insightsRoutes);
  api.use('/admin', admin);

  app.use(API_PREFIX_V1, api);
  app.use(API_PREFIX, api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
