import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/prisma/client.js';
import { toDateKey } from '../src/utils/dates.js';
import { api, app, as, reseed } from './helpers.js';

beforeAll(reseed);

const today = () => toDateKey(new Date());

async function openInstallment(status: 'UPCOMING' | 'OVERDUE' | 'DUE' = 'UPCOMING') {
  return prisma.installment.findFirstOrThrow({
    where: { status, paidAmount: 0 },
    orderBy: { id: 'asc' },
    include: { order: true },
  });
}

describe('installments and payments', () => {
  it('lists installments with the frontend Page shape and computed status', async () => {
    const recovery = await as('recovery');
    const res = await recovery.get('/admin/installments?view=OVERDUE&pageSize=10');
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const item of res.body.items) {
      expect(item.status).toBe('OVERDUE');
      expect(item.daysLate).toBeGreaterThan(0);
    }
    const queue = await recovery.get('/admin/recovery');
    expect(queue.body.total).toBe(res.body.total);
  });

  it('records a partial payment, then the rest, and the installment becomes PAID', async () => {
    const installment = await openInstallment();
    const recovery = await as('recovery');
    const part = Math.floor(installment.amount / 2);

    const first = await recovery.post('/admin/payments', {
      installmentId: installment.id,
      amount: part,
      method: 'JAZZCASH',
      date: today(),
    });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      amount: part,
      method: 'JAZZCASH',
      kind: 'INSTALLMENT',
      installmentNumber: installment.number,
    });
    expect(first.body.receiptNo).toMatch(/^RCP-\d{6}-\d{4}$/);
    expect((await prisma.installment.findUniqueOrThrow({ where: { id: installment.id } })).status).toBe('PARTIAL');

    const second = await recovery.post('/admin/payments', {
      installmentId: installment.id,
      amount: installment.amount - part,
      method: 'CASH',
      date: today(),
    });
    expect(second.status).toBe(201);
    const paid = await prisma.installment.findUniqueOrThrow({ where: { id: installment.id } });
    expect(paid.status).toBe('PAID');
    expect(paid.paidAt).not.toBeNull();

    const receipt = await recovery.get(`/admin/payments/${second.body.id}`);
    expect(receipt.status).toBe(200);
    expect(receipt.body.receiptNo).toBe(second.body.receiptNo);
    // Every role that sees the order or customer ledger may open the receipts listed there.
    for (const role of ['admin', 'manager', 'verifier', 'sales'] as const) {
      expect((await (await as(role)).get(`/admin/payments/${second.body.id}`)).status).toBe(200);
    }
    expect((await request(app).get(api(`/admin/payments/${second.body.id}`))).status).toBe(401);
    expect(await prisma.notification.count({ where: { type: 'PAYMENT' } })).toBeGreaterThan(0);
  });

  it('refuses overpayments, future dates, paid installments and reused receipt numbers', async () => {
    const installment = await openInstallment();
    const recovery = await as('recovery');
    const over = await recovery.post('/admin/payments', {
      installmentId: installment.id,
      amount: installment.amount + 1,
      method: 'CASH',
      date: today(),
    });
    expect(over.status).toBe(422);
    expect(over.body.message).toContain('more than what is left');

    const future = await recovery.post('/admin/payments', {
      installmentId: installment.id,
      amount: 100,
      method: 'CASH',
      date: '2099-01-01',
    });
    expect(future.status).toBe(422);

    const zero = await recovery.post('/admin/payments', {
      installmentId: installment.id,
      amount: 0,
      method: 'CASH',
      date: today(),
    });
    expect(zero.status).toBe(422);

    const existing = await prisma.payment.findFirstOrThrow();
    const reused = await recovery.post('/admin/payments', {
      installmentId: installment.id,
      amount: 100,
      method: 'CASH',
      date: today(),
      receiptNo: existing.receiptNo,
    });
    expect(reused.status).toBe(409);
    // The failed payment did not change the installment (transaction rolled back).
    expect((await prisma.installment.findUniqueOrThrow({ where: { id: installment.id } })).paidAmount).toBe(0);
  });

  it('adds the late fee from the settings when asked, on an overdue installment', async () => {
    const installment = await openInstallment('OVERDUE');
    const recovery = await as('recovery');
    const res = await recovery.post('/admin/payments', {
      installmentId: installment.id,
      amount: 100,
      method: 'CASH',
      date: today(),
      applyLateFee: true,
    });
    expect(res.status).toBe(201);
    const after = await prisma.installment.findUniqueOrThrow({ where: { id: installment.id } });
    expect(after.lateFee).toBeGreaterThan(0);
    expect(after.status).toBe('OVERDUE');
  });

  it('waiving a late fee that is due needs a reason, and the fee never goes above the cap', async () => {
    const installment = await prisma.installment.findFirstOrThrow({
      where: { status: 'OVERDUE', lateFee: 0, paidAmount: 0, dueDate: { lt: new Date(Date.now() - 10 * 86_400_000) } },
    });
    const recovery = await as('recovery');
    const body = { installmentId: installment.id, amount: 100, method: 'CASH', date: today(), applyLateFee: false };
    const silent = await recovery.post('/admin/payments', body);
    expect(silent.status).toBe(422);
    expect(silent.body.message).toContain('waived');
    expect((await recovery.post('/admin/payments', { ...body, note: 'First delay, manager agreed' })).status).toBe(201);

    // A 50% fee capped at Rs 200.
    const admin = await as('admin');
    const settings = (await admin.get('/admin/settings')).body;
    const capped = {
      ...settings,
      lateFee: { ...settings.lateFee, enabled: true, type: 'PERCENT', value: 50, maxAmount: 200 },
    };
    expect((await admin.put('/admin/settings', capped)).status).toBe(200);
    const other = await prisma.installment.findFirstOrThrow({
      where: { status: 'OVERDUE', lateFee: 0, paidAmount: 0, id: { not: installment.id }, amount: { gt: 1000 } },
    });
    const paid = await recovery.post('/admin/payments', { ...body, installmentId: other.id, applyLateFee: true });
    expect(paid.status).toBe(201);
    expect((await prisma.installment.findUniqueOrThrow({ where: { id: other.id } })).lateFee).toBe(200);
    expect((await admin.put('/admin/settings', settings)).status).toBe(200);
  });

  it('only roles with payments.record may record payments', async () => {
    const installment = await openInstallment();
    const verifier = await as('verifier');
    const res = await verifier.post('/admin/payments', {
      installmentId: installment.id,
      amount: 100,
      method: 'CASH',
      date: today(),
    });
    expect(res.status).toBe(403);
  });

  it('records promise-to-pay follow-ups (not in the past)', async () => {
    const installment = await openInstallment('OVERDUE');
    const recovery = await as('recovery');
    expect(
      (
        await recovery.post(`/admin/installments/${installment.id}/follow-ups`, {
          note: 'Will pay',
          promiseToPay: '2020-01-01',
        })
      ).status,
    ).toBe(422);
    const res = await recovery.post(`/admin/installments/${installment.id}/follow-ups`, {
      note: 'Will pay on Friday',
      promiseToPay: today(),
    });
    expect(res.status).toBe(200);
    expect(res.body.promiseToPay).toBe(today());
    expect(res.body.followUps[0].note).toBe('Will pay on Friday'); // newest first, like the mock
  });

  it('summarises finance and the customer ledger', async () => {
    const manager = await as('manager');
    const summary = await manager.get('/admin/finance/summary');
    expect(summary.status).toBe(200);
    expect(summary.body.collectedToday).toBeGreaterThan(0);
    expect(summary.body.monthly).toHaveLength(6);
    expect(summary.body.byMethod.map((m: { method: string }) => m.method)).toEqual([
      'CASH',
      'BANK_TRANSFER',
      'JAZZCASH',
      'EASYPAISA',
    ]);

    const customer = await prisma.payment.findFirstOrThrow({ select: { customerId: true } });
    const ledger = await manager.get(`/admin/customers/${customer.customerId}/ledger`);
    expect(ledger.status).toBe(200);
    expect(ledger.body.paid).toBe(ledger.body.payments.reduce((s: number, p: { amount: number }) => s + p.amount, 0));
  });
});
