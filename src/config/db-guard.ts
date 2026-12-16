/**
 * Guard for commands that wipe or rewrite a database (seed, prisma migrate reset, prisma migrate dev).
 * They may only run on a local database, unless ALLOW_REMOTE_DB_WIPE=yes is set on purpose.
 * Error messages never include the connection string.
 */
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]'];

export function isLocalDatabase(url: string): boolean {
  try {
    return LOCAL_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function assertSafeDatabaseTarget(
  url: string | undefined,
  action: string,
  environment: NodeJS.ProcessEnv = process.env,
): void {
  if (!url) throw new Error(`Refusing to ${action}: no database URL is set.`);
  if (environment.ALLOW_REMOTE_DB_WIPE === 'yes') return;
  if (environment.NODE_ENV === 'production') {
    throw new Error(
      `Refusing to ${action}: NODE_ENV is production. Set ALLOW_REMOTE_DB_WIPE=yes only if you really mean it.`,
    );
  }
  if (!isLocalDatabase(url)) {
    throw new Error(
      `Refusing to ${action}: the database is not on this computer (it may be the live one). ` +
        'Point DATABASE_URL and DIRECT_URL at a local database, or set ALLOW_REMOTE_DB_WIPE=yes only if you really mean it.',
    );
  }
}
