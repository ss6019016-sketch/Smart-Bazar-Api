import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/prisma/client.js';
import { ALL_CHECKS, CUSTOMER, api, app, as, orderableProduct, reseed } from './helpers.js';

let orderNumber = '';
let productId = '';
let stockBefore = 0;
const quantity = 2;

beforeAll(async () => {
  await reseed();
  const product = await prisma.product.findFirstOrThrow({
    where: {
      isActive: true,
      deletedAt: null,
      stockQuantity: { gte: 4 },
      installmentPlans: { some: { advance: { gt: 0 }, tenureMonths: { gte: 6 } } },
    },
    include: { installmentPlans: { orderBy: { tenureMonths: 'asc' } } },
    orderBy: { id: 'asc' },
  });
  productId = product.id;
  stockBefore = product.stockQuantity;
  const plan = product.installmentPlans.find((p) => p.tenureMonths >= 6 && p.advance > 0)!;
  const res = await request(app)
    .post(api('/orders'))
    .send({
      customer: { ...CUSTOMER, phone: '03335550001' },
      items: [{ productId, quantity, tenureMonths: plan.tenureMonths, advance: plan.advance }],
    });
  orderNumber = res.body.orderNumber;
});

describe('order workflow (server-enforced)', () => {
  it('refuses moves that are not allowed', async () => {
    const admin = await as('admin');
    const res = await admin.patch(`/admin/orders/${orderNumber}/status`, { status: 'DELIVERED' });
    expect(res.status).toBe(422);
    expect(res.body.message).toContain('cannot move to');
  });

  it('refuses a status the role may not set (sales staff cannot verify)', async () => {
    const sales = await as('sales');
    const res = await sales.patch(`/admin/orders/${orderNumber}/status`, { status: 'VERIFICATION_PENDING' });
    expect(res.status).toBe(403);
  });

  it('a verification call moves PLACED to VERIFICATION_PENDING and assigns the officer', async () => {
    const verifier = await as('verifier');
    const res = await verifier.post(`/admin/orders/${orderNumber}/calls`, {
      outcome: 'VERIFIED',
      notes: 'Customer confirmed.',
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('VERIFICATION_PENDING');
    expect(res.body.assignedToName).toBe('Bilal Ahmed');
    expect(res.body.verification.checks.phoneVerified).toBe(true);
  });

  it('needs the required checks before VERIFIED', async () => {
    const verifier = await as('verifier');
    const early = await verifier.patch(`/admin/orders/${orderNumber}/status`, { status: 'VERIFIED' });
    expect(early.status).toBe(422);
    const checks = await verifier.patch(`/admin/orders/${orderNumber}/verification`, {
      checks: ALL_CHECKS,
      reference: { name: 'Ali Raza', phone: '03211234567', relation: 'Brother', cnic: '' },
    });
    expect(checks.status).toBe(200);
    expect(checks.body.verification.reference.name).toBe('Ali Raza');
    const ok = await verifier.patch(`/admin/orders/${orderNumber}/status`, { status: 'VERIFIED' });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('VERIFIED');
  });

  it('approving creates the installment schedule in the same transaction', async () => {
    const manager = await as('manager');
    const res = await manager.patch(`/admin/orders/${orderNumber}/status`, {
      status: 'APPROVED',
      note: 'Approved after call.',
    });
    expect(res.status).toBe(200);
    const order = await prisma.order.findUniqueOrThrow({
      where: { orderNumber },
      include: { items: true, installments: { orderBy: { number: 'asc' } } },
    });
    const months = Math.max(...order.items.map((i) => i.tenureMonths));
    expect(order.installments).toHaveLength(months);
    expect(order.installments.reduce((s, i) => s + i.amount, 0)).toBe(order.monthly * months);
    expect(order.installments.every((i) => i.status === 'UPCOMING')).toBe(true);
  });

  it('dispatching takes the stock out', async () => {
    const manager = await as('manager');
    const res = await manager.patch(`/admin/orders/${orderNumber}/status`, { status: 'DISPATCHED' });
    expect(res.status).toBe(200);
    const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(product.stockQuantity).toBe(stockBefore - quantity);
    expect(await prisma.stockMovement.count({ where: { productId, reason: 'SALE', orderNumber } })).toBe(1);
  });

  it('delivering records the advance and moves the schedule to the delivery date', async () => {
    const manager = await as('manager');
    const res = await manager.patch(`/admin/orders/${orderNumber}/status`, {
      status: 'DELIVERED',
      advancePayment: { method: 'CASH', receiptNo: '' },
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DELIVERED');
    expect(res.body.deliveredAt).toBeTruthy();
    expect(res.body.history.map((h: { status: string }) => h.status)).toEqual([
      'PLACED',
      'VERIFICATION_PENDING',
      'VERIFIED',
      'APPROVED',
      'DISPATCHED',
      'DELIVERED',
    ]);
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber }, include: { payments: true } });
    const advance = order.payments.find((p) => p.kind === 'ADVANCE');
    expect(advance?.amount).toBe(order.advance + order.deliveryCharge);
    expect(advance?.receiptNo).toMatch(/^RCP-\d{6}-\d{4}$/);

    const ledger = await manager.get(`/admin/orders/${orderNumber}/ledger`);
    expect(ledger.status).toBe(200);
    expect(ledger.body.paid).toBe(advance?.amount);
    expect(ledger.body.nextDue).not.toBeNull();
    expect(await prisma.activityLog.count({ where: { action: 'ORDER_STATUS', entityId: orderNumber } })).toBe(5);
  });

  it('rejecting needs a reason, and closed orders cannot move', async () => {
    const product = await orderableProduct();
    const placed = await request(app)
      .post(api('/orders'))
      .send({
        customer: { ...CUSTOMER, phone: '03335550002' },
        items: [
          { productId: product.id, quantity: 1, tenureMonths: product.installmentPlans[0]!.tenureMonths, advance: 0 },
        ],
      });
    const verifier = await as('verifier');
    const no = placed.body.orderNumber as string;
    expect((await verifier.patch(`/admin/orders/${no}/status`, { status: 'REJECTED' })).status).toBe(422);
    const rejected = await verifier.patch(`/admin/orders/${no}/status`, {
      status: 'REJECTED',
      reason: 'CNIC did not match.',
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.closingReason).toBe('CNIC did not match.');
    expect((await verifier.patch(`/admin/orders/${no}/status`, { status: 'VERIFIED' })).status).toBe(422);
  });

  it('bulk status reports each failure without stopping', async () => {
    const admin = await as('admin');
    const res = await admin.post('/admin/orders/bulk/status', {
      orderNumbers: [orderNumber, 'SB-000000-0000'],
      status: 'CANCELLED',
      reason: 'Test',
    });
    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(0);
    expect(res.body.failed).toHaveLength(2);
  });
});
