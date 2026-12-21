// Vercel Schedules target (private: no URL, only Vercel's scheduler can call it). Runs the daily jobs
// every morning: installment statuses, overdue and "verification call due" alerts, rate-limit clean-up.
// runDailyJobs() claims the day in the JobRun table, so a repeated delivery does nothing.
import '../dist/src/config/timezone.js';
import { handleSchedule } from '@vercel/schedules';
import { runDailyJobs } from '../dist/src/modules/system/jobs.js';

export const POST = handleSchedule(async () => {
  await runDailyJobs();
});
