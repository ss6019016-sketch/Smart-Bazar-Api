import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/prisma/client.js';
import { LOGINS, api, app, as, reseed } from './helpers.js';

beforeAll(reseed);

describe('auth', () => {
  it('signs in with a demo login and returns the session + refresh token', async () => {
    const res = await request(app)
      .post(api('/auth/login'))
      .send({ ...LOGINS.admin, remember: true });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: LOGINS.admin.email, role: 'SUPER_ADMIN', name: 'Imran Siddiqui' });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(typeof res.body.accessToken).toBe('string');
    expect(typeof res.body.refreshToken).toBe('string');
    expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('rejects a wrong password with the standard error body', async () => {
    const res = await request(app)
      .post(api('/auth/login'))
      .send({ email: LOGINS.admin.email, password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ statusCode: 401, message: 'Incorrect email or password.' });
  });

  it('validates the body (422 with field errors)', async () => {
    const res = await request(app).post(api('/auth/login')).send({ email: 'not-an-email' });
    expect(res.status).toBe(422);
    expect(res.body.statusCode).toBe(422);
    expect(Array.isArray(res.body.errors)).toBe(true);
  });

  it('protects admin routes (401 without a token, 403 without the permission)', async () => {
    expect((await request(app).get(api('/admin/orders'))).status).toBe(401);
    expect((await request(app).get(api('/admin/orders')).set('Authorization', 'Bearer nonsense')).status).toBe(401);
    const sales = await as('sales');
    const res = await sales.get('/admin/staff');
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('You do not have permission to do this.');
    expect((await sales.get('/admin/orders')).status).toBe(200);
  });

  it('returns the signed-in user from GET /auth/me', async () => {
    const res = await (await as('verifier')).get('/auth/me');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: LOGINS.verifier.email, role: 'VERIFICATION_OFFICER' });
  });

  it('rotates refresh tokens, tolerates a concurrent refresh, and revokes the session on a later replay', async () => {
    const login = await request(app)
      .post(api('/auth/login'))
      .send({ ...LOGINS.manager, remember: true });
    const first = login.body.refreshToken as string;

    const refreshed = await request(app).post(api('/auth/refresh')).send({ refreshToken: first });
    expect(refreshed.status).toBe(200);
    const second = refreshed.body.refreshToken as string;
    expect(second).not.toBe(first);
    expect(refreshed.body.user.email).toBe(LOGINS.manager.email);

    // A second tab refreshing with the same token a moment later still gets a session (grace window).
    const concurrent = await request(app).post(api('/auth/refresh')).send({ refreshToken: first });
    expect(concurrent.status).toBe(200);

    // Replaying the rotated token later is treated as theft: every token of the session stops working.
    await prisma.refreshToken.updateMany({
      where: { revokedAt: { not: null } },
      data: { revokedAt: new Date(Date.now() - 60_000) },
    });
    expect((await request(app).post(api('/auth/refresh')).send({ refreshToken: first })).status).toBe(401);
    expect((await request(app).post(api('/auth/refresh')).send({ refreshToken: second })).status).toBe(401);
    expect(
      (await request(app).post(api('/auth/refresh')).send({ refreshToken: concurrent.body.refreshToken })).status,
    ).toBe(401);
  });

  it('logs out (204) and the refresh token no longer works', async () => {
    const login = await request(app).post(api('/auth/login')).send(LOGINS.recovery);
    const out = await request(app)
      .post(api('/auth/logout'))
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ refreshToken: login.body.refreshToken });
    expect(out.status).toBe(204);
    expect((await request(app).post(api('/auth/refresh')).send({ refreshToken: login.body.refreshToken })).status).toBe(
      401,
    );
  });

  it('logout ends every token of the sign-in, including ones from concurrent refreshes', async () => {
    const login = await request(app).post(api('/auth/login')).send(LOGINS.recovery);
    const first = login.body.refreshToken as string;
    // Two tabs refresh with the same token at once: both get a pair (grace window).
    const tabA = await request(app).post(api('/auth/refresh')).send({ refreshToken: first });
    const tabB = await request(app).post(api('/auth/refresh')).send({ refreshToken: first });
    expect([tabA.status, tabB.status]).toEqual([200, 200]);
    const out = await request(app).post(api('/auth/logout')).send({ refreshToken: tabA.body.refreshToken });
    expect(out.status).toBe(204);
    for (const token of [first, tabA.body.refreshToken, tabB.body.refreshToken]) {
      expect((await request(app).post(api('/auth/refresh')).send({ refreshToken: token })).status).toBe(401);
    }
  });

  it('changes the password only with the current one and a strong new one', async () => {
    const login = await request(app).post(api('/auth/login')).send(LOGINS.sales);
    const auth = { Authorization: `Bearer ${login.body.accessToken}` };
    const weak = await request(app)
      .post(api('/auth/change-password'))
      .set(auth)
      .send({ currentPassword: LOGINS.sales.password, newPassword: 'short' });
    expect(weak.status).toBe(422);
    const wrong = await request(app)
      .post(api('/auth/change-password'))
      .set(auth)
      .send({ currentPassword: 'nope', newPassword: 'NewPass@456' });
    expect([401, 422]).toContain(wrong.status);
    const ok = await request(app)
      .post(api('/auth/change-password'))
      .set(auth)
      .send({ currentPassword: LOGINS.sales.password, newPassword: 'NewPass@456' });
    expect(ok.status).toBe(204);
    expect(
      (await request(app).post(api('/auth/login')).send({ email: LOGINS.sales.email, password: 'NewPass@456' })).status,
    ).toBe(200);
  });
});
