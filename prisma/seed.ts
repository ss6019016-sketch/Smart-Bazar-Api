import '../src/config/timezone.js';
import { env } from '../src/config/env.js';
import { createPrismaClient } from '../src/prisma/client.js';
import { seedDatabase } from './seed-data/load.js';

/**
 * npm run seed: wipes the database and loads the demo data (same as the frontend mock).
 * Uses DIRECT_URL when set: one long transaction is better on a direct connection than on a pooler.
 */
async function main(): Promise<void> {
  const prisma = createPrismaClient(env.DIRECT_URL || env.DATABASE_URL, 2);
  try {
    const started = Date.now();
    const summary = await seedDatabase(prisma, { bcryptRounds: env.BCRYPT_ROUNDS });
    // eslint-disable-next-line no-console
    console.log(`Seeded in ${((Date.now() - started) / 1000).toFixed(1)}s:`, summary);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  // Print the message only: driver errors can contain connection details.
  // eslint-disable-next-line no-console
  console.error(
    'Seed failed:',
    error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/\S+/g, '[connection string]') : error,
  );
  process.exitCode = 1;
});
