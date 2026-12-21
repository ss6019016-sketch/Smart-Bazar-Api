import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/prisma/client.js';
import { api, app, as, reseed, tokenFor } from './helpers.js';

// Smallest valid PNG (1×1) and a tiny PDF, recognised by their first bytes.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n%test\n');

async function upload(who: 'admin' | 'sales' | 'verifier', bytes: Buffer, name: string, purpose?: string) {
  const token = await tokenFor(who);
  return request(app)
    .post(api(`/admin/uploads${purpose ? `?purpose=${purpose}` : ''}`))
    .set('Authorization', `Bearer ${token}`)
    .attach('file', bytes, { filename: name });
}

let orderNumber = '';

beforeAll(async () => {
  await reseed();
  const order = await prisma.order.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
  orderNumber = order.orderNumber;
});

describe('public images', () => {
  it('get a public URL', async () => {
    const res = await upload('admin', PNG, 'photo.png');
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/\/uploads\/images\/\d{4}\/\d{2}\/[a-f0-9]{24}\.png$/);
    const path = new URL(res.body.url).pathname;
    const served = await request(app).get(path);
    expect(served.status).toBe(200);
  });

  it('refuse PDF files (they are not images)', async () => {
    const res = await upload('admin', PDF, 'file.pdf');
    expect(res.status).toBe(415);
  });
});

describe('private documents', () => {
  it('need orders.verify to upload', async () => {
    const res = await upload('sales', PNG, 'cnic.png', 'document');
    expect(res.status).toBe(403);
  });

  it('are stored privately and only streamed to signed-in staff with permission', async () => {
    const up = await upload('verifier', PNG, 'cnic.png', 'document');
    expect(up.status).toBe(201);
    expect(up.body.url).toMatch(/^private:local:documents\//);

    const verifier = await as('verifier');
    const added = await verifier.post(`/admin/orders/${orderNumber}/documents`, {
      kind: 'CNIC_FRONT',
      name: 'cnic.png',
      url: up.body.url,
    });
    expect(added.status).toBe(200);
    const doc = added.body.verification.documents.find((d: { name: string }) => d.name === 'cnic.png');
    // The panel never sees the storage reference.
    expect(doc.url).toBe(`secure:admin/documents/${doc.id}/file`);

    const anonymous = await request(app).get(api(`/admin/documents/${doc.id}/file`));
    expect(anonymous.status).toBe(401);

    const file = await verifier.get(`/admin/documents/${doc.id}/file`).buffer(true);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.compare(file.body as Buffer, PNG)).toBe(0);

    // Not reachable through the public /uploads folder.
    const key = String(up.body.url).replace('private:local:', '');
    expect((await request(app).get(`/uploads/${key}`)).status).toBe(404);
    expect((await request(app).get(`/uploads/../private-uploads/${key}`)).status).toBe(404);

    // Removed documents are gone.
    const removed = await verifier.delete(`/admin/orders/${orderNumber}/documents/${doc.id}`);
    expect(removed.status).toBe(200);
    expect((await verifier.get(`/admin/documents/${doc.id}/file`)).status).toBe(404);
  });

  it('refuse crafted references', async () => {
    const verifier = await as('verifier');
    for (const url of ['private:local:../../.env', 'private:local:documents/2026/12/x.png', 'javascript:alert(1)']) {
      const res = await verifier.post(`/admin/orders/${orderNumber}/documents`, { kind: 'OTHER', name: 'x', url });
      expect(res.status, url).toBe(422);
    }
  });
});
