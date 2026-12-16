import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { ENDPOINTS } from '../src/docs/endpoints.js';
import { api, app, reseed, tokenFor } from './helpers.js';

beforeAll(reseed);

/** Placeholder values that do not exist: the route must answer, not fall through to "Cannot GET". */
const fill = (path: string) =>
  path
    .replace(':slug', 'no-such-slug')
    .replace(':orderNumber', 'SB-000000-0000')
    .replace(':type', 'sales')
    .replace(':key', 'delivery-policy')
    .replace(/:(\w+)/g, 'no-such-id');

describe('every documented endpoint is mounted', () => {
  for (const endpoint of ENDPOINTS) {
    if (endpoint.path === '/admin/demo/reset') continue;
    it(`${endpoint.method.toUpperCase()} ${endpoint.path}`, async () => {
      const token = await tokenFor('admin');
      const agent = request(app);
      const req = agent[endpoint.method](api(fill(endpoint.path))).set('Authorization', `Bearer ${token}`);
      const res = ['post', 'put', 'patch'].includes(endpoint.method) ? await req.send({}) : await req;
      expect(res.status).toBeLessThan(500);
      expect(String(res.body?.message ?? '')).not.toMatch(/^Cannot (GET|POST|PUT|PATCH|DELETE)/);
    });
  }
});

describe('documented shapes', () => {
  it('GET /admin/dashboard returns kpis and charts for a range, 422 for a bad range', async () => {
    const token = await tokenFor('admin');
    const ok = await request(app)
      .get(api('/admin/dashboard?from=2026-11-16&to=2026-12-15'))
      .set('Authorization', `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.kpis.length).toBeGreaterThan(5);
    expect(ok.body.ordersOverTime.labels).toHaveLength(30);
    const bad = await request(app)
      .get(api('/admin/dashboard?from=2026-12-15&to=2026-11-16'))
      .set('Authorization', `Bearer ${token}`);
    expect(bad.status).toBe(422);
  });

  it('GET /admin/reports/:type returns a Report and CSV', async () => {
    const token = await tokenFor('admin');
    for (const type of ['sales', 'order-status', 'collections', 'recovery', 'products', 'cities', 'officers']) {
      const res = await request(app)
        .get(api(`/admin/reports/${type}?from=2026-06-01&to=2026-12-15`))
        .set('Authorization', `Bearer ${token}`);
      expect(res.status, type).toBe(200);
      expect(res.body).toMatchObject({ type, range: { from: '2026-06-01', to: '2026-12-15' } });
      expect(Array.isArray(res.body.rows)).toBe(true);
    }
    const csv = await request(app)
      .get(api('/admin/reports/sales?from=2026-06-01&to=2026-12-15&format=csv'))
      .set('Authorization', `Bearer ${token}`);
    expect(csv.headers['content-type']).toContain('text/csv');
  });

  it('public catalog endpoints answer with the storefront shapes', async () => {
    const list = await request(app).get(api('/products?category=mobiles&sort=price-asc&page=1&pageSize=12'));
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThan(0);
    const slug = list.body.items[0].slug;
    const product = await request(app).get(api(`/products/${slug}`));
    expect(product.body.slug).toBe(slug);
    expect(product.body.sku).toBeUndefined();
    expect((await request(app).get(api(`/products/${slug}/related`))).body.length).toBeGreaterThan(0);
    expect((await request(app).get(api('/products/no-such-product'))).status).toBe(404);
    expect((await request(app).get(api('/settings'))).body.storeName).toBeTruthy();
    expect((await request(app).get(api('/pages'))).body.faqs.length).toBeGreaterThan(0);
    expect((await request(app).get(api('/banners?placement=hero'))).body.length).toBeGreaterThan(0);
  });

  it('GET /health reports the database', async () => {
    const res = await request(app).get('/health');
    expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
    // /api/v1 stays available as an alias of /api.
    expect((await request(app).get('/api/v1/settings')).status).toBe(200);
    expect((await request(app).get('/api/health')).status).toBe(200);
  });
});
