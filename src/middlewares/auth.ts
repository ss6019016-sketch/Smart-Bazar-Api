import type { NextFunction, Request, Response } from 'express';
import type { Permission } from '../contracts/index.js';
import { roleCan } from '../domain/rules.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';
import { prisma } from '../prisma/client.js';
import { HttpError } from '../utils/http-error.js';

const EXPIRED = 'Your session has expired. Please sign in again.';

function bearer(req: Request): string | null {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() || null : null;
}

/** Reads the access token and loads the staff member; null when missing, invalid, expired or deactivated. */
async function resolveUser(req: Request): Promise<Express.AuthUser | null> {
  const token = bearer(req);
  const payload = token ? verifyAccessToken(token) : null;
  if (!payload) return null;
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });
  if (!user?.isActive) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

/** 401 unless a valid access token of an active staff member is sent. */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const user = await resolveUser(req);
  if (!user) {
    next(new HttpError(401, EXPIRED));
    return;
  }
  req.user = user;
  next();
}

/** Like `authenticate`, but lets anonymous requests through (req.user stays undefined). */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  req.user = (await resolveUser(req)) ?? undefined;
  next();
}

/** 403 unless the signed-in role has the permission (ROLE_PERMISSIONS, identical to the frontend). */
export function authorize(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new HttpError(401, EXPIRED));
    } else if (!roleCan(req.user.role, permission)) {
      next(new HttpError(403, 'You do not have permission to do this.'));
    } else {
      next();
    }
  };
}

/** The signed-in user of an authenticated route. */
export function actorOf(req: Request): Express.AuthUser {
  if (!req.user) throw new HttpError(401, EXPIRED);
  return req.user;
}

/** Throws 403 unless the user has the permission (for checks that depend on the request body). */
export function assertCan(
  user: Express.AuthUser,
  permission: Permission,
  message = 'You do not have permission to do this.',
): void {
  if (!roleCan(user.role, permission)) throw new HttpError(403, message);
}
