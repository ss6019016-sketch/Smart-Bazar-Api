import { Router } from 'express';
import { authorize } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import * as finance from '../finance/finance.controller.js';
import { customerLedgerSchema } from '../finance/finance.schema.js';
import * as controller from './customers.controller.js';
import {
  customerIdSchema,
  customerNoteSchema,
  listCustomersSchema,
  lookupSchema,
  mergeSchema,
  updateCustomerSchema,
} from './customers.schema.js';

/** /admin/customers */
export const customerRoutes = Router();
customerRoutes.get('/', authorize('customers.view'), validate(listCustomersSchema), controller.list);
customerRoutes.get('/export', authorize('orders.export'), validate(listCustomersSchema), controller.exportAll);
customerRoutes.get('/lookup', authorize('orders.create'), validate(lookupSchema), controller.lookup);
customerRoutes.get('/duplicates', authorize('customers.view'), controller.duplicates);
customerRoutes.get('/:customerId', authorize('customers.view'), validate(customerIdSchema), controller.profile);
customerRoutes.patch('/:customerId', authorize('customers.edit'), validate(updateCustomerSchema), controller.update);
customerRoutes.get(
  '/:customerId/ledger',
  authorize('customers.view'),
  validate(customerLedgerSchema),
  finance.customerLedger,
);
customerRoutes.post(
  '/:customerId/notes',
  authorize('customers.view'),
  validate(customerNoteSchema),
  controller.addNote,
);
customerRoutes.post('/:customerId/merge', authorize('customers.edit'), validate(mergeSchema), controller.merge);
