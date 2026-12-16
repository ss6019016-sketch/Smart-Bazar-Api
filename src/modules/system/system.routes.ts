import { Router, type Request, type Response } from 'express';
import { env } from '../../config/env.js';
import { actorOf, authorize } from '../../middlewares/auth.js';
import { prisma } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { resetInstallmentStatusCache } from '../finance/installment-status.js';
import { resetDailyJobsCache } from './jobs.js';

/** GET /health: liveness plus a database round trip (503 when the database is unreachable). */
export async function health(_req: Request, res: Response): Promise<void> {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'ok',
      database: 'ok',
      latencyMs: Date.now() - started,
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({ status: 'error', database: 'unreachable', time: new Date().toISOString() });
  }
}

/**
 * POST /admin/demo/reset: wipes the database and loads the demo data again. Only when
 * ALLOW_DEMO_RESET=true (never allowed in production by the env loader). 204.
 */
async function resetDemo(req: Request, res: Response): Promise<void> {
  if (!env.ALLOW_DEMO_RESET) fail(403, 'Resetting the demo data is turned off on this server.');
  const { seedDatabase } = await import('../../../prisma/seed-data/load.js');
  await seedDatabase(prisma, { actorName: actorOf(req).name });
  resetInstallmentStatusCache();
  resetDailyJobsCache();
  res.status(204).end();
}

export const demoRoutes = Router();
demoRoutes.post('/reset', authorize('settings.manage'), resetDemo);
