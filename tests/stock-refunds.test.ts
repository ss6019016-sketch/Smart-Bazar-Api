import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/prisma/client.js';
import { ALL_CHECKS, CUSTOMER, api, app, as, reseed } from './helpers.js';

let productId = '';
let tenureMonths = 0;
let advance = 0;
let phoneCounter = 0;

/** A website order for `quantity` units, moved to VERIFIED. */
async function verifiedOrder(quantity: number, customer: Partial<typeof CUSTOMER> = {}): Promise<string> {
  phoneCounter += 1;
  const res = await request(app)
    .post(api('/orders'))
    .send({
      customer: { ...CUSTOMER, phone: `0333777${String(phoneCounter).padStart(4, '0')}`, ...customer },
      items: [{ productId, quantity, tenureMonths, advance }],
    });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const orderNumber = res.body.orderNumber as string;
  const verifier = await as('verifier');
  await verifier.patch(`/admin/orders/${orderNumber}/status`, { status: 'VERIFICATION_PENDING' });
  await verifier.patch(`/admin/orders/${orderNumber}/verification`, {
    checks: ALL_CHECKS,
    reference: { name: 'Ali Raza', phone: '03211234567', relation: 'Brother', cnic: '' },
  });
  const ok = await verifier.patch(`/admin/orders/${orderNumber}/status`, { status: 'VERIFIED' });
  expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  return orderNumber;
}

const product = () => prisma.product.findUniqueOrThrow({ where: { id: productId } });

beforeAll(async () => {
  await reseed();
  const p = await prisma.product.findFirstOrThrow({
    where: {
      isActive: true,
      deletedAt: null,
      stockQuantity: { gte: 4 },
      installmentPlans: { some: { advance: { gt: 0 } } },
    },
    include: { installmentPlans: { orderBy: { tenureMonths: 'asc' } } },
    orderBy: { id: 'asc' },
  });
  productId = p.id;
  const plan = p.installmentPlans.find((x) => x.advance > 0)!;
  tenureMonths = plan.tenureMonths;
  advance = plan.advance;
  // A known starting point: 3 units on the shelf, none held.
  await prisma.product.update({ where: { id: productId }, data: { stockQuantity: 3, reservedQuantity: 0 } });
});

describe('stock reservation (M7)', () => {
  it('approval holds stock, a second approval that does not fit is refused, cancel gives it back', async () => {
    const manager = await as('manager');
    const first = await verifiedOrder(2);
    const second = await verifiedOrder(2);

    expect((await manager.patch(`/admin/orders/${first}/status`, { status: 'APPROVED' })).status).toBe(200);
    expect((await product()).reservedQuantity).toBe(2);

    const refused = await manager.patch(`/admin/orders/${second}/status`, { status: 'APPROVED' });
    expect(refused.status).toBe(422);
    expect(refused.body.message).toContain('1 available');
    expect((await prisma.order.findUniqueOrThrow({ where: { orderNumber: second } })).status).toBe('VERIFIED');

    // Stock held for an approved order cannot be adjusted away either.
    const adjust = await manager.post('/admin/inventory/adjustments', {
      productId,
      direction: 'OUT',
      quantity: 2,
      reason: 'DAMAGE',
      note: 'test',
    });
    expect(adjust.status).toBe(422);
    expect(adjust.body.message).toContain('held for approved orders');

    const cancel = await manager.patch(`/admin/orders/${first}/status`, {
      status: 'CANCELLED',
      reason: 'Customer changed mind',
    });
    expect(cancel.status).toBe(200);
    expect((await product()).reservedQuantity).toBe(0);
    expect((await manager.patch(`/admin/orders/${second}/status`, { status: 'APPROVED' })).status).toBe(200);
  });

  it('two approvals at the same moment never hold more than the shelf', async () => {
    await prisma.product.update({ where: { id: productId }, data: { stockQuantity: 2, reservedQuantity: 0 } });
    const a = await verifiedOrder(2);
    const b = await verifiedOrder(2);
    const manager = await as('manager');
    const results = await Promise.all([
      manager.patch(`/admin/orders/${a}/status`, { status: 'APPROVED' }),
      manager.patch(`/admin/orders/${b}/status`, { status: 'APPROVED' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    expect((await product()).reservedQuantity).toBe(2);
  });

  it('dispatch turns the hold into a sale', async () => {
    const manager = await as('manager');
    const approved = await prisma.order.findFirstOrThrow({
      where: { status: 'APPROVED', items: { some: { productId } } },
      orderBy: { createdAt: 'desc' },
    });
    const res = await manager.patch(`/admin/orders/${approved.orderNumber}/status`, { status: 'DISPATCHED' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const after = await product();
    expect(after.stockQuantity).toBe(0);
    expect(after.reservedQuantity).toBe(0);
    expect(after.stockStatus).toBe('out_of_stock');
  });

  it('the product form cannot set stock below what is held', async () => {
    await prisma.product.update({ where: { id: productId }, data: { stockQuantity: 5, reservedQuantity: 3 } });
    const admin = await as('admin');
    const current = await admin.get(`/admin/products/${productId}`);
    expect(current.body.reservedQuantity).toBe(3);
    const body = { ...current.body, stockQuantity: 2 };
    const res = await admin.put(`/admin/products/${productId}`, body);
    expect(res.status).toBe(422);
    await prisma.product.update({ where: { id: productId }, data: { stockQuantity: 10, reservedQuantity: 0 } });
  });
});

describe('website orders do not change a known customer (M8)', () => {
  it('keeps the profile address, flags ADDRESS_CHANGED and stores the new address on the order', async () => {
    const existing = await prisma.customer.findFirstOrThrow({ where: { deletedAt: null, phone: { not: '' } } });
    const res = await request(app)
      .post(api('/orders'))
      .send({
        customer: { ...CUSTOMER, phone: existing.phone, cnic: '', city: 'Quetta', address: 'Somewhere else 99' },
        items: [{ productId, quantity: 1, tenureMonths, advance }],
      });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const after = await prisma.customer.findUniqueOrThrow({ where: { id: existing.id } });
    expect(after.city).toBe(existing.city);
    expect(after.address).toBe(existing.address);
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: res.body.orderNumber } });
    expect(order.flags).toContain('ADDRESS_CHANGED');
    expect(order.customerCity).toBe('Quetta');
  });
});

describe('refunds (H7)', () => {
  let orderNumber = '';

  beforeAll(async () => {
    // A delivered order with its advance paid, then returned.
    const manager = await as('manager');
    orderNumber = await verifiedOrder(1);
    await manager.patch(`/admin/orders/${orderNumber}/status`, { status: 'APPROVED' });
    await manager.patch(`/admin/orders/${orderNumber}/status`, { status: 'DISPATCHED' });
    const delivered = await manager.patch(`/admin/orders/${orderNumber}/status`, {
      status: 'DELIVERED',
      advancePayment: { method: 'CASH', receiptNo: '' },
    });
    expect(delivered.status, JSON.stringify(delivered.body)).toBe(200);
  });

  const refund = (who: 'manager' | 'recovery', amount: number) =>
    as(who).then((agent) =>
      agent.post(`/admin/orders/${orderNumber}/refunds`, {
        amount,
        method: 'CASH',
        date: new Date().toISOString().slice(0, 10),
        reason: 'Returned in the box',
      }),
    );

  it('only for returned or cancelled orders, and only with payments.refund', async () => {
    expect((await refund('manager', 1)).status).toBe(422);
    const manager = await as('manager');
    const returned = await manager.patch(`/admin/orders/${orderNumber}/status`, {
      status: 'RETURNED',
      reason: 'Customer returned it',
    });
    expect(returned.status).toBe(200);
    expect((await refund('recovery', 1)).status).toBe(403);
  });

  it('never more than was paid, shows in the ledger and in the finance summary', async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber } });
    const paid =
      (await prisma.payment.aggregate({ where: { orderId: order.id }, _sum: { amount: true } }))._sum.amount ?? 0;
    expect(paid).toBeGreaterThan(0);
    expect((await refund('manager', paid + 1)).status).toBe(422);
    const ok = await refund('manager', paid);
    expect(ok.status).toBe(201);
    expect(ok.body.receiptNo).toMatch(/^REF-\d{6}-\d{4}$/);
    expect((await refund('manager', 1)).status).toBe(422);

    const manager = await as('manager');
    const ledger = await manager.get(`/admin/orders/${orderNumber}/ledger`);
    expect(ledger.body.refunded).toBe(paid);
    expect(ledger.body.refunds).toHaveLength(1);
    const summary = await manager.get('/admin/finance/summary');
    expect(summary.body.refundedThisMonth).toBeGreaterThanOrEqual(paid);
    expect(summary.body.netThisMonth).toBe(summary.body.collectedThisMonth - summary.body.refundedThisMonth);
  });
});
