import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { toCsv } from '../../utils/csv.js';
import { dashboardSchema, reportSchema, searchSchema } from './insights.schema.js';
import * as insights from './insights.service.js';

export async function dashboard(req: Request, res: Response): Promise<void> {
  const { query } = input(req, dashboardSchema);
  res.json(await insights.dashboard(query));
}

/** GET /admin/reports/:type: the Report, or its table as CSV with ?format=csv. */
export async function report(req: Request, res: Response): Promise<void> {
  const { params, query } = input(req, reportSchema);
  const result = await insights.report(params.type, { from: query.from, to: query.to });
  if (query.format !== 'csv') {
    res.json(result);
    return;
  }
  const csv = toCsv(
    result.rows,
    result.columns.map((c) => ({ header: c.label, value: (row: Record<string, string | number>) => row[c.key] ?? '' })),
  );
  res.type('text/csv; charset=utf-8').attachment(`report-${params.type}-${query.from}-to-${query.to}.csv`).send(csv);
}

export async function search(req: Request, res: Response): Promise<void> {
  const { query } = input(req, searchSchema);
  res.json(await insights.search(actorOf(req), query.q));
}
