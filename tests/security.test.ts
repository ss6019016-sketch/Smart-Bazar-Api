import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertSafeDatabaseTarget, isLocalDatabase } from '../src/config/db-guard.js';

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
