import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/prisma/client.js';
import { resetInstallmentStatusCache } from '../src/modules/finance/installment-status.js';
import { resetDailyJobsCache } from '../src/modules/system/jobs.js';
import { seedDatabase } from '../prisma/seed-data/load.js';

export const app = createApp();
export const api = (path: string) => `/api${path}`;

export const LOGINS = {
  admin: { email: 'admin@smartbazar.pk', password: 'Admin@123' },
  manager: { email: 'manager@smartbazar.pk', password: 'Manager@123' },
  verifier: { email: 'verify@smartbazar.pk', password: 'Verify@123' },
  sales: { email: 'sales@smartbazar.pk', password: 'Sales@123' },
  recovery: { email: 'recovery@smartbazar.pk', password: 'Recovery@123' },
} as const;

/** Fresh demo data (same as `npm run seed`). */
export async function reseed(): Promise<void> {
  await seedDatabase(prisma, { bcryptRounds: 4 });
  resetInstallmentStatusCache();
  resetDailyJobsCache();
}

const tokens = new Map<string, string>();

/** Access token of a demo user (cached per test file). */
export async function tokenFor(who: keyof typeof LOGINS): Promise<string> {
  const cached = tokens.get(who);
  if (cached) return cached;
  const res = await request(app)
    .post(api('/auth/login'))
    .send({ ...LOGINS[who], remember: false });
  if (res.status !== 200) throw new Error(`Login of ${who} failed: ${res.status} ${JSON.stringify(res.body)}`);
  tokens.set(who, res.body.accessToken as string);
  return res.body.accessToken as string;
}

export function clearTokens(): void {
  tokens.clear();
}

/** Authenticated request helpers. */
export async function as(who: keyof typeof LOGINS) {
  const token = await tokenFor(who);
  const auth = { Authorization: `Bearer ${token}` };
  return {
    get: (path: string) => request(app).get(api(path)).set(auth),
    post: (path: string, body: object = {}) => request(app).post(api(path)).set(auth).send(body),
    put: (path: string, body: object = {}) => request(app).put(api(path)).set(auth).send(body),
    patch: (path: string, body: object = {}) => request(app).patch(api(path)).set(auth).send(body),
    delete: (path: string) => request(app).delete(api(path)).set(auth),
  };
}

/** An in-stock, visible product with its plans (for checkout tests). */
export async function orderableProduct(minStock = 5) {
  const product = await prisma.product.findFirstOrThrow({
    where: { isActive: true, deletedAt: null, stockQuantity: { gte: minStock }, installmentPlans: { some: {} } },
    include: { installmentPlans: { orderBy: { tenureMonths: 'asc' } } },
    orderBy: { id: 'asc' },
  });
  return product;
}

export const CUSTOMER = {
  fullName: 'Test Customer',
  phone: '03111234567',
  cnic: '35202-1234567-1',
  city: 'Lahore',
  address: 'House 12, Street 4, Johar Town',
};

export const ALL_CHECKS = {
  cnicFront: true,
  cnicBack: true,
  cnicValid: true,
  phoneVerified: true,
  addressVerified: true,
  reference: true,
  incomeProof: true,
};
