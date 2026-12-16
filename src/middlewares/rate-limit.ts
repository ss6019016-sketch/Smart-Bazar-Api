import { rateLimit } from 'express-rate-limit';
import { env, isTest } from '../config/env.js';

const windowMs = env.RATE_LIMIT_WINDOW_MINUTES * 60_000;
const message = (text: string) => ({ statusCode: 429, message: text });

/** General limit for the whole API (per IP). */
export const apiLimiter = rateLimit({
  windowMs,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  message: message('Too many requests. Please slow down and try again in a few minutes.'),
});

/** Strict limit on sign-in attempts (failed and successful both count). */
export const loginLimiter = rateLimit({
  windowMs,
  limit: env.LOGIN_RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  message: message('Too many sign-in attempts. Please wait 15 minutes and try again.'),
});

/** Strict limit on public order look-ups (track order, order by number) against guessing. */
export const trackLimiter = rateLimit({
  windowMs,
  limit: env.TRACK_RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  message: message('Too many order look-ups. Please wait a few minutes and try again.'),
});

/** Checkout and contact form: a few per minute is plenty for a real customer. */
export const formLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  message: message('Too many submissions. Please wait a minute and try again.'),
});
