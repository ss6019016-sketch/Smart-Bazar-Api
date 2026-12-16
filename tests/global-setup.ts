import { execSync } from 'node:child_process';
import { testDatabaseUrl } from './test-db.js';

/** Creates / migrates the test database once before the run. Each test file reseeds it. */
export default function setup(): void {
  const url = testDatabaseUrl();
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url } });
}
