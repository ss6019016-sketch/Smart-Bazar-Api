import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './finance.controller.js';
import {
  followUpSchema,
  listInstallmentsSchema,
  paymentIdSchema,
  recordPaymentSchema,
  recordRefundSchema,
} from './finance.schema.js';

/** Mounted at /admin: installments, recovery, payments and the finance summary. */
export const financeRoutes = Router();
financeRoutes.get('/installments', validate(listInstallmentsSchema), controller.installments);
financeRoutes.post(
  '/installments/:installmentId/follow-ups',
  authorize('recovery.manage'),
  validate(followUpSchema),
  controller.addFollowUp,
);
financeRoutes.get('/recovery', authorize('recovery.manage'), validate(listInstallmentsSchema), controller.recovery);
financeRoutes.post('/payments', authorize('payments.record'), validate(recordPaymentSchema), controller.recordPayment);
financeRoutes.get('/payments/:paymentId', validate(paymentIdSchema), controller.payment);
financeRoutes.post(
  '/orders/:orderNumber/refunds',
  authorize('payments.refund'),
  validate(recordRefundSchema),
  controller.recordRefund,
);
financeRoutes.get('/finance/summary', authorize('finance.view'), controller.summary);
