import { createHmac, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ROLES, type Role } from '../../contracts/index.js';
import { env } from '../../config/env.js';

const ISSUER = 'smart-bazar-api';
const AUDIENCE = 'smart-bazar-admin';

/** Claims of the access token. The frontend reads sub, name, role, iat and exp. */
export interface AccessTokenPayload {
  sub: string;
  name: string;
  role: Role;
  iat: number;
  exp: number;
}

export function signAccessToken(user: { id: string; name: string; role: Role }): { token: string; expiresAt: Date } {
  const token = jwt.sign({ name: user.name, role: user.role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: user.id,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
  });
  const { exp } = jwt.decode(token) as { exp: number };
  return { token, expiresAt: new Date(exp * 1000) };
}

/** The payload of a valid token signed by this API, or null (bad signature, expired, wrong audience...). */
export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof payload !== 'object' || typeof payload.sub !== 'string' || !ROLES.includes(payload['role'])) {
      return null;
    }
    return payload as AccessTokenPayload;
  } catch {
    return null;
  }
}

/** A new opaque refresh token (only its HMAC is stored). */
export function newRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHmac('sha256', env.JWT_REFRESH_SECRET).update(token).digest('hex');
}

/** Refresh token lifetime: 7 days with "Remember me", 8 hours without (configurable). */
export function refreshTtlMs(remember: boolean): number {
  return remember ? env.REFRESH_TOKEN_TTL_DAYS * 86_400_000 : env.REFRESH_TOKEN_TTL_HOURS_SHORT * 3_600_000;
}
