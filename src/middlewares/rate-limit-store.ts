import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';
import { prisma } from '../prisma/client.js';

/**
 * express-rate-limit store kept in PostgreSQL (table RateLimitHit).
 *
 * On Vercel every function instance has its own memory, so the default memory store lets an attacker
 * spread attempts over instances. This store is shared by all instances. It costs one small query per
 * request, so it is used only for the strict, low-volume limits (sign-in, order look-ups, forms).
 */
export class PostgresStore implements Store {
  /** Counts are shared between instances, so express-rate-limit must not treat them as local. */
  readonly localKeys = false;
  private windowMs = 60_000;

  constructor(readonly prefix: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const id = this.prefix + key;
    // One atomic statement: a new or expired window starts at 1, otherwise the count goes up.
    const rows = await prisma.$queryRaw<{ hits: number; resetAt: Date }[]>`
      INSERT INTO "RateLimitHit" ("key", "hits", "resetAt")
      VALUES (${id}, 1, now() + ${this.windowMs} * interval '1 millisecond')
      ON CONFLICT ("key") DO UPDATE SET
        "hits" = CASE WHEN "RateLimitHit"."resetAt" <= now() THEN 1 ELSE "RateLimitHit"."hits" + 1 END,
        "resetAt" = CASE WHEN "RateLimitHit"."resetAt" <= now() THEN EXCLUDED."resetAt" ELSE "RateLimitHit"."resetAt" END
      RETURNING "hits", "resetAt"`;
    const row = rows[0];
    return { totalHits: Number(row?.hits ?? 1), resetTime: row?.resetAt };
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const row = await prisma.rateLimitHit.findUnique({ where: { key: this.prefix + key } });
    return row && row.resetAt > new Date() ? { totalHits: row.hits, resetTime: row.resetAt } : undefined;
  }

  async decrement(key: string): Promise<void> {
    await prisma.rateLimitHit.updateMany({
      where: { key: this.prefix + key, hits: { gt: 0 } },
      data: { hits: { decrement: 1 } },
    });
  }

  async resetKey(key: string): Promise<void> {
    await prisma.rateLimitHit.deleteMany({ where: { key: this.prefix + key } });
  }
}

/** Deletes expired counters (called by the daily job). Returns how many were removed. */
export async function purgeExpiredRateLimits(): Promise<number> {
  // The database clock decides, like in increment().
  return prisma.$executeRaw`DELETE FROM "RateLimitHit" WHERE "resetAt" < now()`;
}
