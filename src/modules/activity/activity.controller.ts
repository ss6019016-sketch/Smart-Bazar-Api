import type { Request, Response } from 'express';
import { input } from '../../middlewares/validate.js';
import { sendCsv } from '../../utils/respond.js';
import { listActivitySchema } from './activity.schema.js';
import * as activity from './activity.service.js';

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listActivitySchema);
  res.json(await activity.list(query));
}

export async function exportAll(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listActivitySchema);
  const rows = await activity.exportAll(query);
  if (query.format === 'csv') {
    sendCsv(res, 'activity-log', rows, [
      { header: 'Time', value: (r) => r.at },
      { header: 'User', value: (r) => r.userName },
      { header: 'Action', value: (r) => r.action },
      { header: 'Entity', value: (r) => r.entity },
      { header: 'Entity id', value: (r) => r.entityId },
      { header: 'Summary', value: (r) => r.summary },
    ]);
    return;
  }
  res.json(rows);
}
