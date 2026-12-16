import 'dotenv/config';

/**
 * The tests wipe their database, so they never touch the real one. They use TEST_DATABASE_URL, or,
 * only when DATABASE_URL is a local server, the same database name with "_test" appended
 * (smart_bazar -> smart_bazar_test). A remote DATABASE_URL (Neon) without TEST_DATABASE_URL stops the run.
 */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error('Set TEST_DATABASE_URL in .env before running the tests.');
  const url = new URL(base);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
    throw new Error(
      'DATABASE_URL is not a local database: set TEST_DATABASE_URL to a separate database for the tests.',
    );
  }
  const name = url.pathname.replace(/^\//, '') || 'smart_bazar';
  url.pathname = `/${name.endsWith('_test') ? name : `${name}_test`}`;
  return url.toString();
}
