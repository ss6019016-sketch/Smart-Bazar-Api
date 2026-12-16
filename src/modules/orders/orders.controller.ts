import type { Request, Response } from 'express';
import type { AdminOrder } from '../../contracts/index.js';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { sendCsv } from '../../utils/respond.js';
import * as finance from '../finance/finance.service.js';
import {
  adminCreateOrderSchema,
  bulkAssignSchema,
  bulkStatusSchema,
  callLogSchema,
  documentIdSchema,
  documentSchema,
  listOrdersSchema,
  noteSchema,
  orderSchema,
  placeOrderSchema,
  publicOrderSchema,
  statusChangeSchema,
  trackOrderSchema,
  verificationSchema,
} from './orders.schema.js';
import * as orders from './orders.service.js';

// ---------------------------------------------------------------- public

export async function place(req: Request, res: Response): Promise<void> {
  const { body } = input(req, placeOrderSchema);
  res.status(201).json(await orders.placeOrder(body));
}

export async function publicOrder(req: Request, res: Response): Promise<void> {
  const { params } = input(req, publicOrderSchema);
  // A header, not a query parameter, so the secret never lands in request logs or browser history.
  const token = req.get('x-order-token')?.trim().slice(0, 100) ?? '';
  res.json(await orders.publicOrder(params.orderNumber, token));
}

export async function track(req: Request, res: Response): Promise<void> {
  const { body } = input(req, trackOrderSchema);
  res.json(await orders.track(body.orderNumber, body.phone));
}

// ---------------------------------------------------------------- admin

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listOrdersSchema);
  res.json(await orders.list(query));
}

export async function counts(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listOrdersSchema);
  res.json(await orders.counts(query));
}

/** GET /admin/orders/export: JSON (AdminOrder[]) or CSV with ?format=csv. */
export async function exportAll(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listOrdersSchema);
  const rows = await orders.exportAll(query);
  if (query.format !== 'csv') {
    res.json(rows);
    return;
  }
  sendCsv<AdminOrder>(res, 'orders', rows, [
    { header: 'Order', value: (o) => o.orderNumber },
    { header: 'Date', value: (o) => o.createdAt },
    { header: 'Status', value: (o) => o.status },
    { header: 'Source', value: (o) => o.source },
    { header: 'Customer', value: (o) => o.customer.fullName },
    { header: 'Phone', value: (o) => o.customer.phone },
    { header: 'CNIC', value: (o) => o.customer.cnic ?? '' },
    { header: 'City', value: (o) => o.customer.city },
    { header: 'Products', value: (o) => o.items.map((i) => `${i.quantity} x ${i.name}`).join('; ') },
    { header: 'Tenure (months)', value: (o) => o.items.map((i) => i.plan.tenureMonths).join('; ') },
    { header: 'Advance', value: (o) => o.totals.advance },
    { header: 'Monthly', value: (o) => o.totals.monthly },
    { header: 'Total', value: (o) => o.totals.total },
    { header: 'Delivery charge', value: (o) => o.totals.deliveryCharge },
    { header: 'Officer', value: (o) => o.assignedToName ?? '' },
  ]);
}

export async function get(req: Request, res: Response): Promise<void> {
  const { params } = input(req, orderSchema);
  res.json(await orders.get(params.orderNumber));
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = input(req, adminCreateOrderSchema);
  res.status(201).json(await orders.create(actorOf(req), body));
}

export async function changeStatus(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, statusChangeSchema);
  res.json(await orders.changeStatus(actorOf(req), params.orderNumber, body));
}

export async function bulkStatus(req: Request, res: Response): Promise<void> {
  const { body } = input(req, bulkStatusSchema);
  const { orderNumbers, ...change } = body;
  res.json(await orders.bulkStatus(actorOf(req), orderNumbers, change));
}

export async function assign(req: Request, res: Response): Promise<void> {
  const { body } = input(req, bulkAssignSchema);
  res.json(await orders.assign(actorOf(req), body.orderNumbers, body.staffId));
}

export async function updateVerification(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, verificationSchema);
  res.json(await orders.updateVerification(actorOf(req), params.orderNumber, body));
}

export async function addCall(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, callLogSchema);
  res.json(await orders.addCall(actorOf(req), params.orderNumber, body));
}

export async function addDocument(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, documentSchema);
  res.json(await orders.addDocument(actorOf(req), params.orderNumber, body));
}

export async function removeDocument(req: Request, res: Response): Promise<void> {
  const { params } = input(req, documentIdSchema);
  res.json(await orders.removeDocument(actorOf(req), params.orderNumber, params.documentId));
}

export async function addNote(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, noteSchema);
  res.json(await orders.addNote(actorOf(req), params.orderNumber, body.text));
}

export async function ledger(req: Request, res: Response): Promise<void> {
  const { params } = input(req, orderSchema);
  res.json(await finance.orderLedger(params.orderNumber));
}
