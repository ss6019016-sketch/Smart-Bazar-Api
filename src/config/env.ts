import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((value) => value === 'true' || value === '1');
const list = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

/** Every environment variable the API reads, validated once at start-up. */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  PUBLIC_URL: z.url().default('http://localhost:3000'),
  CORS_ORIGINS: list,
  APP_TIMEZONE: z.string().default('Asia/Karachi'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  /** Pooled connection used by the running app (Neon: the -pooler host). */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required (a PostgreSQL connection string).'),
  /** Direct (unpooled) connection used by migrations and the seed. Defaults to DATABASE_URL. */
  DIRECT_URL: z.string().optional(),
  /** Pool size per API instance. */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  JWT_SECRET: z.string({ message: 'JWT_SECRET is required.' }).min(32, 'JWT_SECRET must be at least 32 characters.'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters.'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 60)
    .default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  REFRESH_TOKEN_TTL_HOURS_SHORT: z.coerce.number().int().min(1).max(72).default(8),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(600),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  TRACK_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),

  CLOUDINARY_CLOUD_NAME: z.string().default(''),
  CLOUDINARY_API_KEY: z.string().default(''),
  CLOUDINARY_API_SECRET: z.string().default(''),
  CLOUDINARY_FOLDER: z.string().default('smart-bazar'),
  /** Vercel Blob public store for website images (written by `vercel storage connect`). */
  BLOB_READ_WRITE_TOKEN: z.string().default(''),
  /** Vercel Blob private store for CNIC and other order documents (connected with --prefix DOCUMENTS). */
  DOCUMENTS_READ_WRITE_TOKEN: z.string().default(''),
  UPLOAD_DIR: z.string().default('uploads'),
  UPLOAD_MAX_MB: z.coerce.number().positive().max(50).default(5),

  ALLOW_DEMO_RESET: bool,
});

export type Env = z.infer<typeof schema>;

function load(): Env {
  // JWT_ACCESS_SECRET is the older name of JWT_SECRET and is still accepted.
  const parsed = schema.safeParse({
    ...process.env,
    JWT_SECRET: process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET,
  });
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n');
    throw new Error(`Invalid environment variables:\n${problems}\nCopy .env.example to .env and fill it in.`);
  }
  const env = parsed.data;
  if (env.JWT_SECRET === env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different.');
  }
  if (env.NODE_ENV === 'production' && env.ALLOW_DEMO_RESET) {
    throw new Error('ALLOW_DEMO_RESET must be false in production.');
  }
  return env;
}

export const env = load();

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
export const useCloudinary = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
