import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/prisma/client.js';
import { CUSTOMER, api, app, as, orderableProduct, reseed } from './helpers.js';

beforeAll(reseed);

const place = (body: object) => request(app).post(api('/orders')).send(body);

describe('placing an order (public checkout)', () => {
  it('computes every amount on the server and ignores client prices', async () => {
    const product = await orderableProduct();
    const plan = product.installmentPlans[0]!;
    const res = await place({
      customer: CUSTOMER,
      items: [
        {
          productId: product.id,
          quantity: 2,
          tenureMonths: plan.tenureMonths,
          advance: plan.advance,
          price: 1,
          total: 1,
        },
      ],
      totals: { advance: 0, monthly: 1, total: 1 },
    });
    expect(res.status).toBe(201);
    expect(res.body.orderNumber).toMatch(/^SB-\d{6}-\d{4}$/);
    expect(res.body.status).toBe('PLACED');
    expect(res.body.items[0]).toMatchObject({ productId: product.id, price: product.price, quantity: 2 });
    expect(res.body.items[0].plan).toEqual({
      tenureMonths: plan.tenureMonths,
      advance: plan.advance,
      monthly: plan.monthly,
      total: plan.total,
    });
    expect(res.body.totals).toMatchObject({
      advance: plan.advance * 2,
      monthly: plan.monthly * 2,
      total: plan.total * 2,
    });
    // Public responses never contain the CNIC or the address; the phone is masked.
    expect(res.body.customer.cnic).toBeUndefined();
    expect(res.body.customer.address).toBe('');
    expect(res.body.customer.phone).not.toBe(CUSTOMER.phone);

    const stored = await prisma.order.findUniqueOrThrow({
      where: { orderNumber: res.body.orderNumber },
      include: { history: true },
    });
    expect(stored.customerCnic).toBe(CUSTOMER.cnic);
    expect(stored.history.map((h) => h.status)).toEqual(['PLACED']);
    expect(
      await prisma.notification.count({ where: { type: 'NEW_ORDER', title: `New order ${res.body.orderNumber}` } }),
    ).toBe(1);
    expect(await prisma.activityLog.count({ where: { action: 'ORDER_CREATED', entityId: res.body.orderNumber } })).toBe(
      1,
    );
  });

  it('raises the advance only within the plan and re-spreads the monthly amount', async () => {
    const product = await orderableProduct();
    const plan = product.installmentPlans.find((p) => p.tenureMonths > 1) ?? product.installmentPlans[0]!;
    const res = await place({
      customer: { ...CUSTOMER, phone: '03111234568', cnic: '' },
      items: [{ productId: product.id, quantity: 1, tenureMonths: plan.tenureMonths, advance: plan.advance + 5000 }],
    });
    expect(res.status).toBe(201);
    expect(res.body.items[0].plan.advance).toBeGreaterThanOrEqual(plan.advance);
    expect(res.body.items[0].plan.monthly).toBeLessThanOrEqual(plan.monthly);
  });

  it('validates the phone, CNIC and address (422 with errors)', async () => {
    const product = await orderableProduct();
    const res = await place({
      customer: { ...CUSTOMER, phone: '12345', cnic: '123', address: 'short' },
      items: [
        { productId: product.id, quantity: 1, tenureMonths: product.installmentPlans[0]!.tenureMonths, advance: 0 },
      ],
    });
    expect(res.status).toBe(422);
    const paths = (res.body.errors as { path: string }[]).map((e) => e.path).join(' ');
    expect(paths).toContain('phone');
    expect(paths).toContain('cnic');
    expect(paths).toContain('address');
  });

  it('refuses a tenure the product does not offer, and too little stock', async () => {
    const product = await orderableProduct();
    const badTenure = await place({
      customer: CUSTOMER,
      items: [{ productId: product.id, quantity: 1, tenureMonths: 59, advance: 0 }],
    });
    expect(badTenure.status).toBe(422);
    expect(badTenure.body.message).toContain('no longer available');

    await prisma.product.update({ where: { id: product.id }, data: { stockQuantity: 1 } });
    const noStock = await place({
      customer: CUSTOMER,
      items: [
        { productId: product.id, quantity: 3, tenureMonths: product.installmentPlans[0]!.tenureMonths, advance: 0 },
      ],
    });
    expect(noStock.status).toBe(422);
    await prisma.product.update({ where: { id: product.id }, data: { stockQuantity: product.stockQuantity } });
  });

  it('reuses the customer with the same phone and flags blacklisted customers', async () => {
    const product = await orderableProduct();
    const line = {
      productId: product.id,
      quantity: 1,
      tenureMonths: product.installmentPlans[0]!.tenureMonths,
      advance: 0,
    };
    const first = await place({ customer: { ...CUSTOMER, phone: '03220000001', cnic: '' }, items: [line] });
    const second = await place({
      customer: { ...CUSTOMER, phone: '03220000001', cnic: '42101-7654321-3' },
      items: [line],
    });
    const [a, b] = await Promise.all(
      [first, second].map((r) => prisma.order.findUniqueOrThrow({ where: { orderNumber: r.body.orderNumber } })),
    );
    expect(a!.customerId).toBe(b!.customerId);
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: a!.customerId } });
    expect(customer.cnic).toBe('42101-7654321-3');

    await prisma.customer.update({ where: { id: customer.id }, data: { tags: ['BLACKLISTED'] } });
    const third = await place({ customer: { ...CUSTOMER, phone: '03220000001', cnic: '' }, items: [line] });
    const flagged = await prisma.order.findUniqueOrThrow({ where: { orderNumber: third.body.orderNumber } });
    expect(flagged.flags).toContain('BLACKLISTED_CUSTOMER');
    expect(
      await prisma.notification.count({ where: { type: 'BLACKLIST', title: { contains: third.body.orderNumber } } }),
    ).toBe(1);
  });
});

describe('order success page (public GET /orders/:orderNumber)', () => {
  it('needs the view token returned by checkout; without it the order cannot be read', async () => {
    const product = await orderableProduct();
    const plan = product.installmentPlans[0]!;
    const placed = await place({
      customer: { ...CUSTOMER, fullName: 'Hina Tariq Malik', phone: '03334445556', cnic: '' },
      items: [{ productId: product.id, quantity: 1, tenureMonths: plan.tenureMonths, advance: plan.advance }],
    });
    expect(placed.status).toBe(201);
    const { orderNumber, viewToken } = placed.body as { orderNumber: string; viewToken: string };
    expect(viewToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(placed.body.customer.fullName).toBe('Hina');

    const missing = await request(app).get(api(`/orders/${orderNumber}`));
    const wrong = await request(app)
      .get(api(`/orders/${orderNumber}`))
      .set('X-Order-Token', 'x'.repeat(32));
    const unknown = await request(app).get(api('/orders/SB-990101-0000')).set('X-Order-Token', viewToken);
    for (const res of [missing, wrong, unknown]) expect(res.status).toBe(404);
    expect(missing.body).toEqual(unknown.body);
    expect(wrong.body).toEqual(unknown.body);

    const ok = await request(app)
      .get(api(`/orders/${orderNumber.toLowerCase()}`))
      .set('X-Order-Token', viewToken);
    // The token is only read from the header, never from the URL.
    const inQuery = await request(app).get(api(`/orders/${orderNumber}?t=${viewToken}`));
    expect(inQuery.status).toBe(404);
    expect(ok.status).toBe(200);
    expect(ok.body.orderNumber).toBe(orderNumber);
    expect(ok.body.customer.fullName).toBe('Hina');
    expect(ok.body.customer.address).toBe('');
    expect(ok.body.viewToken).toBeUndefined();

    const admin = await as('admin');
    const adminView = await admin.get(`/admin/orders/${orderNumber}`);
    expect(adminView.body.customer.fullName).toBe('Hina Tariq Malik');
    expect(adminView.body.viewToken).toBeUndefined();
  });

  it('cannot open seeded or older orders that have no token', async () => {
    const res = await request(app).get(api('/orders/SB-261210-4821')).set('X-Order-Token', 'anything');
    expect(res.status).toBe(404);
  });
});

describe('tracking an order', () => {
  it('finds the demo order with order number + mobile and returns safe fields only', async () => {
    const res = await request(app)
      .post(api('/orders/track'))
      .send({ orderNumber: 'sb-261210-4821', phone: '03001234567' });
    expect(res.status).toBe(200);
    expect(res.body.orderNumber).toBe('SB-261210-4821');
    expect(res.body.customer.cnic).toBeUndefined();
    expect(res.body.customer.address).toBe('');
    expect(res.body.customer.phone).toMatch(/\*/);
    expect(res.body.customer.fullName).not.toContain(' ');
    expect(res.body.viewToken).toBeUndefined();
    for (const event of res.body.history) expect(event.by).toBe('');
  });

  it('gives the same 404 for a wrong phone and an unknown order', async () => {
    const wrongPhone = await request(app)
      .post(api('/orders/track'))
      .send({ orderNumber: 'SB-261210-4821', phone: '03009999999' });
    const unknown = await request(app)
      .post(api('/orders/track'))
      .send({ orderNumber: 'SB-990101-0000', phone: '03001234567' });
    expect(wrongPhone.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(wrongPhone.body).toEqual(unknown.body);
  });

  it('lists and counts orders in the admin panel', async () => {
    const admin = await as('admin');
    const list = await admin.get('/admin/orders?pageSize=5&sort=createdAt:desc');
    expect(list.status).toBe(200);
    expect(Object.keys(list.body).sort()).toEqual(['items', 'page', 'pageSize', 'total', 'totalPages']);
    expect(list.body.items).toHaveLength(5);
    expect(list.body.items[0].customer.cnic ?? '').toBeTypeOf('string');
    const counts = await admin.get('/admin/orders/counts');
    expect(counts.body.ALL).toBe(list.body.total);
    const csv = await admin.get('/admin/orders/export?format=csv&status=DELIVERED');
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('Order,Date,Status');
  });
});
