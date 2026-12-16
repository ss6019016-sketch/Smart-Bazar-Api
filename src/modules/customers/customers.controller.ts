import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { sendCsv } from '../../utils/respond.js';
import {
  customerIdSchema,
  customerNoteSchema,
  listCustomersSchema,
  lookupSchema,
  mergeSchema,
  updateCustomerSchema,
} from './customers.schema.js';
import * as customers from './customers.service.js';

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listCustomersSchema);
  res.json(await customers.list(query));
}

/** GET /admin/customers/export: JSON (CustomerSummary[]) or CSV with ?format=csv. */
export async function exportAll(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listCustomersSchema);
  const rows = await customers.exportAll(query);
  if (query.format !== 'csv') {
    res.json(rows);
    return;
  }
  sendCsv(res, 'customers', rows, [
    { header: 'Name', value: (c) => c.fullName },
    { header: 'Phone', value: (c) => c.phone },
    { header: 'CNIC', value: (c) => c.cnic },
    { header: 'City', value: (c) => c.city },
    { header: 'Address', value: (c) => c.address },
    { header: 'Tags', value: (c) => c.tags.join(' ') },
    { header: 'Orders', value: (c) => c.orderCount },
    { header: 'Total', value: (c) => c.totalSpent },
    { header: 'Paid', value: (c) => c.paid },
    { header: 'Outstanding', value: (c) => c.outstanding },
    { header: 'Overdue', value: (c) => c.overdue },
    { header: 'Last order', value: (c) => c.lastOrderAt ?? '' },
  ]);
}

export async function profile(req: Request, res: Response): Promise<void> {
  const { params } = input(req, customerIdSchema);
  res.json(await customers.profile(params.customerId));
}

export async function lookup(req: Request, res: Response): Promise<void> {
  const { query } = input(req, lookupSchema);
  res.json(await customers.lookup(query.phone, query.cnic));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, updateCustomerSchema);
  res.json(await customers.update(actorOf(req), params.customerId, body));
}

export async function addNote(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, customerNoteSchema);
  res.json(await customers.addNote(actorOf(req), params.customerId, body.text));
}

export async function duplicates(_req: Request, res: Response): Promise<void> {
  res.json(await customers.duplicates());
}

export async function merge(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, mergeSchema);
  res.json(await customers.merge(actorOf(req), params.customerId, body.sourceId));
}
