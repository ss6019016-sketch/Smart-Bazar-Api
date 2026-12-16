import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { formLimiter, trackLimiter } from '../../middlewares/rate-limit.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './orders.controller.js';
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

/** Public: checkout, order success, Track Order. */
export const publicOrderRoutes = Router();
publicOrderRoutes.post('/', formLimiter, validate(placeOrderSchema), controller.place);
publicOrderRoutes.post('/track', trackLimiter, validate(trackOrderSchema), controller.track);
publicOrderRoutes.get('/:orderNumber', trackLimiter, validate(publicOrderSchema), controller.publicOrder);

/** /admin/orders */
export const adminOrderRoutes = Router();
adminOrderRoutes.get('/', authorize('orders.view'), validate(listOrdersSchema), controller.list);
adminOrderRoutes.get('/counts', authorize('orders.view'), validate(listOrdersSchema), controller.counts);
adminOrderRoutes.get('/export', authorize('orders.export'), validate(listOrdersSchema), controller.exportAll);
adminOrderRoutes.post('/', authorize('orders.create'), validate(adminCreateOrderSchema), controller.create);
// The per-status permission (orders.verify / orders.edit) is checked for each order by the workflow.
adminOrderRoutes.post('/bulk/status', authorize('orders.view'), validate(bulkStatusSchema), controller.bulkStatus);
adminOrderRoutes.post('/bulk/assign', authorize('orders.edit'), validate(bulkAssignSchema), controller.assign);
adminOrderRoutes.get('/:orderNumber', authorize('orders.view'), validate(orderSchema), controller.get);
adminOrderRoutes.get('/:orderNumber/ledger', authorize('orders.view'), validate(orderSchema), controller.ledger);
adminOrderRoutes.patch(
  '/:orderNumber/status',
  authorize('orders.view'),
  validate(statusChangeSchema),
  controller.changeStatus,
);
adminOrderRoutes.patch(
  '/:orderNumber/verification',
  authorize('orders.verify'),
  validate(verificationSchema),
  controller.updateVerification,
);
adminOrderRoutes.post('/:orderNumber/calls', authorize('orders.verify'), validate(callLogSchema), controller.addCall);
adminOrderRoutes.post(
  '/:orderNumber/documents',
  authorize('orders.verify'),
  validate(documentSchema),
  controller.addDocument,
);
adminOrderRoutes.delete(
  '/:orderNumber/documents/:documentId',
  authorize('orders.verify'),
  validate(documentIdSchema),
  controller.removeDocument,
);
adminOrderRoutes.post('/:orderNumber/notes', authorize('orders.view'), validate(noteSchema), controller.addNote);
