import { randomBytes, timingSafeEqual } from 'node:crypto';

/** 24 random bytes as base64url (32 characters): the secret in the order-success link. */
export function createViewToken(): string {
  return randomBytes(24).toString('base64url');
}

/** Constant-time comparison; false when the order has no token (orders placed before tokens existed). */
export function sameToken(stored: string | null, given: string): boolean {
  if (!stored || !given) return false;
  const a = Buffer.from(stored);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
