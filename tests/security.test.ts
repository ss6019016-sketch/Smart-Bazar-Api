import type { Options } from 'express-rate-limit';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { assertSafeDatabaseTarget, isLocalDatabase } from '../src/config/db-guard.js';
import type { NotificationType } from '../src/contracts/index.js';
import { PostgresStore, purgeExpiredRateLimits } from '../src/middlewares/rate-limit-store.js';
import { LOCK_MINUTES, MAX_FAILED_LOGINS } from '../src/modules/auth/auth.service.js';
import { visibleTypes } from '../src/modules/notifications/notifications.service.js';
import { prisma } from '../src/prisma/client.js';
import { LOGINS, api, app, as, clearTokens, reseed, tokenFor } from './helpers.js';

describe('database guard for seed / reset / migrate dev', () => {
  const remote = 'postgresql://user@example-pooler.neon.tech/neondb';
  const local = 'postgresql://postgres@localhost:5433/smart_bazar';

  it('knows local databases', () => {
    expect(isLocalDatabase(local)).toBe(true);
    expect(isLocalDatabase('postgresql://postgres@127.0.0.1/x')).toBe(true);
    expect(isLocalDatabase(remote)).toBe(false);
    expect(isLocalDatabase('not a url')).toBe(false);
  });

  it('refuses remote databases and production, unless explicitly allowed', () => {
    expect(() => assertSafeDatabaseTarget(local, 'seed', { NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertSafeDatabaseTarget(remote, 'seed', { NODE_ENV: 'development' })).toThrow(/not on this computer/);
    expect(() => assertSafeDatabaseTarget(local, 'seed', { NODE_ENV: 'production' })).toThrow(/production/);
    expect(() => assertSafeDatabaseTarget(undefined, 'seed', {})).toThrow(/no database URL/);
    expect(() =>
      assertSafeDatabaseTarget(remote, 'seed', { NODE_ENV: 'production', ALLOW_REMOTE_DB_WIPE: 'yes' }),
    ).not.toThrow();
  });

  it('never puts the connection string in the error', () => {
    expect(() => assertSafeDatabaseTarget(remote, 'seed', {})).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('neon.tech') }),
    );
  });
});

describe('API docs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('are served outside production', async () => {
    const { createApp } = await import('../src/app.js');
    expect((await request(createApp()).get('/api/docs.json')).status).toBe(200);
  });

  it('are not served in production', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ALLOW_DEMO_RESET', 'false');
    const { createApp } = await import('../src/app.js');
    const app = createApp();
    expect((await request(app).get('/api/docs.json')).status).toBe(404);
    expect((await request(app).get('/api/docs/')).status).toBe(404);
  });
});

describe('account lockout after wrong passwords', () => {
  beforeAll(async () => {
    await reseed();
    clearTokens();
  });

  const login = (password: string) =>
    request(app).post(api('/auth/login')).send({ email: LOGINS.verifier.email, password, remember: false });

  it('a correct password in between resets the counter', async () => {
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) expect((await login('Wrong@1234')).status).toBe(401);
    expect((await login(LOGINS.verifier.password)).status).toBe(200);
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) expect((await login('Wrong@1234')).status).toBe(401);
    expect((await login(LOGINS.verifier.password)).status).toBe(200);
  });

  it('locks the account on the 5th wrong password, even for the right password, and reports it', async () => {
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) expect((await login('Wrong@1234')).status).toBe(401);
    const fifth = await login('Wrong@1234');
    expect(fifth.status).toBe(429);
    expect(fifth.body.message).toMatch(/locked for \d+ more minute/);
    const right = await login(LOGINS.verifier.password);
    expect(right.status).toBe(429);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: LOGINS.verifier.email } });
    expect(user.lockedUntil!.getTime()).toBeGreaterThan(Date.now() + (LOCK_MINUTES - 1) * 60_000);
    expect(await prisma.activityLog.count({ where: { action: 'LOGIN_LOCKED', entityId: user.id } })).toBe(1);

    // Only staff managers see the SECURITY notification.
    const admin = await as('admin');
    const forAdmin = await admin.get('/admin/notifications?type=SECURITY');
    expect(forAdmin.body.items).toHaveLength(1);
    const forSales = await (await as('sales')).get('/admin/notifications?type=SECURITY');
    expect(forSales.body.items).toHaveLength(0);

    // An administrator's password reset lifts the lock.
    const reset = await admin.post(`/admin/staff/${user.id}/reset-password`);
    expect(reset.status).toBe(200);
    expect((await login(reset.body.temporaryPassword as string)).status).toBe(200);
  });

  it('unknown emails never lock anything and get the same 401', async () => {
    for (let i = 0; i < MAX_FAILED_LOGINS + 1; i++) {
      const res = await request(app)
        .post(api('/auth/login'))
        .send({ email: 'nobody@smartbazar.pk', password: 'Wrong@1234', remember: false });
      expect(res.status).toBe(401);
    }
  });
});

describe('notifications are filtered by role', () => {
  beforeAll(async () => {
    await reseed();
    clearTokens();
  });

  it('each role only gets the types its permissions allow, and the unread count matches', async () => {
    for (const role of ['admin', 'manager', 'verifier', 'sales', 'recovery'] as const) {
      const session = await as(role);
      const res = await session.get('/admin/notifications?pageSize=500');
      expect(res.status).toBe(200);
      const me = await session.get('/auth/me');
      const allowed = visibleTypes(me.body.role);
      for (const item of res.body.items as { type: NotificationType }[]) expect(allowed).toContain(item.type);
      const unread = await prisma.notification.count({ where: { read: false, type: { in: allowed } } });
      expect(res.body.unread).toBe(unread);
    }
    expect(visibleTypes('SALES_STAFF')).not.toContain('PAYMENT');
    expect(visibleTypes('RECOVERY_OFFICER')).not.toContain('LOW_STOCK');
    expect(visibleTypes('SUPER_ADMIN')).toContain('SECURITY');
    expect(visibleTypes('MANAGER')).not.toContain('SECURITY');
  });

  it('marking all as read only touches the visible types', async () => {
    const before = await prisma.notification.count({ where: { read: false, type: 'PAYMENT' } });
    await (await as('sales')).post('/admin/notifications/read', { all: true });
    expect(await prisma.notification.count({ where: { read: false, type: 'PAYMENT' } })).toBe(before);
  });
});

describe('shared rate-limit store (PostgreSQL)', () => {
  it('counts per key across calls, resets after the window and on resetKey', async () => {
    const store = new PostgresStore('test:');
    store.init({ windowMs: 60_000 } as Options);
    expect((await store.increment('1.2.3.4')).totalHits).toBe(1);
    const second = await store.increment('1.2.3.4');
    expect(second.totalHits).toBe(2);
    expect(second.resetTime!.getTime()).toBeGreaterThan(Date.now());
    expect((await store.increment('5.6.7.8')).totalHits).toBe(1);
    // A second store (another serverless instance) sees the same count.
    const other = new PostgresStore('test:');
    other.init({ windowMs: 60_000 } as Options);
    expect((await other.increment('1.2.3.4')).totalHits).toBe(3);
    await store.decrement('1.2.3.4');
    expect((await store.get('1.2.3.4'))?.totalHits).toBe(2);
    await store.resetKey('1.2.3.4');
    expect((await store.increment('1.2.3.4')).totalHits).toBe(1);

    const short = new PostgresStore('short:');
    short.init({ windowMs: 50 } as Options);
    await short.increment('ip');
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect((await short.increment('ip')).totalHits).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(await purgeExpiredRateLimits()).toBeGreaterThanOrEqual(1);
  });
});

describe('uploads', () => {
  it('refuses SVG files (they can carry script)', async () => {
    const token = await tokenFor('admin');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const res = await request(app)
      .post(api('/admin/uploads'))
      .set('Authorization', `Bearer ${token}`)
      .attach('file', svg, { filename: 'logo.svg', contentType: 'image/svg+xml' });
    expect(res.status).toBe(415);
  });
});
