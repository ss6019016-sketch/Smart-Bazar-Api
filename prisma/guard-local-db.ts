import 'dotenv/config';
import { assertSafeDatabaseTarget } from '../src/config/db-guard.js';

/** Runs before `npm run db:migrate` and `npm run db:reset`: same database choice as prisma.config.ts. */
try {
  assertSafeDatabaseTarget(
    process.env.DIRECT_URL || process.env.DATABASE_URL,
    process.argv[2] ?? 'change the database',
  );
} catch (error) {
  // eslint-disable-next-line no-console
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
