import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env.js';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';

/** A Prisma client over the node-postgres driver adapter. */
export function createPrismaClient(connectionString: string, max = env.DATABASE_POOL_MAX): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max, connectionTimeoutMillis: 15_000 }) });
}

/** The one Prisma client of the running app: the pooled DATABASE_URL (Neon's -pooler host). */
export const prisma = createPrismaClient(env.DATABASE_URL);

/** A client usable both inside and outside a transaction. */
export type Db = Prisma.TransactionClient | typeof prisma;
export type Tx = Prisma.TransactionClient;

/** Runs `work` in one database transaction (every multi-table change goes through here). */
export function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(work, { maxWait: 10_000, timeout: 30_000 });
}
