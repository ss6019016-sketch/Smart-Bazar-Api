import type { Request, Response } from 'express';
import { roleCan, type Permission } from '../../contracts/index.js';
import { actorOf, assertCan } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import {
  customerLedgerSchema,
  followUpSchema,
  listInstallmentsSchema,
  paymentIdSchema,
  recordPaymentSchema,
  recordRefundSchema,
} from './finance.schema.js';
import * as refunds from './refunds.service.js';
import * as finance from './finance.service.js';
import { HttpError } from '../../utils/http-error.js';

/** A receipt is listed in the order and customer ledgers, so the roles that see those ledgers may open it. */
const RECEIPT_PERMISSIONS: readonly Permission[] = [
  'orders.view',
  'customers.view',
  'installments.view',
  'payments.record',
];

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
  const user = actorOf(req);
  if (!RECEIPT_PERMISSIONS.some((permission) => roleCan(user.role, permission))) {
    throw new HttpError(403, 'You do not have permission to do this.');
  }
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

export async function recordRefund(req: Request, res: Response): Promise<void> {
  const { params, body } = input(req, recordRefundSchema);
  res.status(201).json(await refunds.recordRefund(actorOf(req), params.orderNumber, body));
}
