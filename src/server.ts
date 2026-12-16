import './config/timezone.js';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { startScheduler } from './modules/system/jobs.js';
import { prisma } from './prisma/client.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info(`Smart Bazar API listening on http://localhost:${env.PORT} (docs at /api/docs)`);
});
const stopScheduler = startScheduler();

let closing = false;
function shutdown(signal: string): void {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'Shutting down');
  stopScheduler();
  server.close(() => {
    prisma
      .$disconnect()
      .catch(() => undefined)
      .finally(() => process.exit(0));
  });
  // Force exit if open connections keep the server alive.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => logger.error({ err: reason }, 'Unhandled promise rejection'));
