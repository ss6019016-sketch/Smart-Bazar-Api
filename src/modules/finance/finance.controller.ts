import type { Request, Response } from 'express';
import { actorOf, assertCan } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import {
  customerLedgerSchema,
  followUpSchema,
  listInstallmentsSchema,
  paymentIdSchema,
  recordPaymentSchema,
} from './finance.schema.js';
import * as finance from './finance.service.js';

/** Installments of one customer need customers.view; the full list needs installments.view. */
export async function installments(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listInstallmentsSchema);
  assertCan(actorOf(req), query.customerId ? 'customers.view' : 'installments.view');
  res.json(await finance.listInstallments(query));
}

export async function recovery(req: Request, res: Response): Promise<void> {
  const { query } = input(req, listInstallmentsSchema);
  res.json(await finance.recovery(query));
}

export async function addFollowUp(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, followUpSchema);
  res.json(await finance.addFollowUp(actorOf(req), params.installmentId, body));
}

export async function recordPayment(req: Request, res: Response): Promise<void> {
  const { body } = input(req, recordPaymentSchema);
  res.status(201).json(await finance.recordPayment(actorOf(req), body));
}

export async function payment(req: Request, res: Response): Promise<void> {
  const { params } = input(req, paymentIdSchema);
  res.json(await finance.payment(params.paymentId));
}

export async function summary(_req: Request, res: Response): Promise<void> {
  res.json(await finance.summary());
}

export async function customerLedger(req: Request, res: Response): Promise<void> {
  const { params } = input(req, customerLedgerSchema);
  res.json(await finance.customerLedger(params.customerId));
}
