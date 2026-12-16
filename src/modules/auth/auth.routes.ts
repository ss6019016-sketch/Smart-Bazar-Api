import { Router } from 'express';
import { authenticate, optionalAuth } from '../../middlewares/auth.js';
import { loginLimiter } from '../../middlewares/rate-limit.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './auth.controller.js';
import { changePasswordSchema, loginSchema, logoutSchema, profileSchema, refreshSchema } from './auth.schema.js';

export const authRoutes = Router();

authRoutes.post('/login', loginLimiter, validate(loginSchema), controller.login);
authRoutes.post('/refresh', validate(refreshSchema), controller.refresh);
authRoutes.post('/logout', optionalAuth, validate(logoutSchema), controller.logout);
authRoutes.get('/me', authenticate, controller.me);
authRoutes.patch('/me', authenticate, validate(profileSchema), controller.updateProfile);
authRoutes.post('/change-password', authenticate, validate(changePasswordSchema), controller.changePassword);
