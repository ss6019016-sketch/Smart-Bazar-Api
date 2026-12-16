import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

/**
 * Prisma CLI configuration (migrations, seed).
 *
 * Neon with connection pooling: the running app uses the pooled DATABASE_URL (src/prisma/client.ts),
 * while migrations need a direct connection, so the CLI uses DIRECT_URL. Prisma 7 no longer accepts
 * `url` / `directUrl` in schema.prisma; this file is where they go now.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DIRECT_URL ? env('DIRECT_URL') : env('DATABASE_URL'),
  },
});
