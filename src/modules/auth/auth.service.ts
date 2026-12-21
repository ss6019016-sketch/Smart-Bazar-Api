import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { AuthSession, ProfileUpdate } from '../../contracts/index.js';
import { env } from '../../config/env.js';
import { prisma, transaction } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { logActivity, notify } from '../system/audit.js';
import { loadStaffUser } from '../staff/staff.mapper.js';
import { hashRefreshToken, newRefreshToken, refreshTtlMs, signAccessToken } from './tokens.js';

/** AuthSession plus the refresh token (the frontend's AuthSession ignores the extra fields). */
export interface SessionResponse extends AuthSession {
  refreshToken: string;
  refreshExpiresAt: string;
}

export interface ClientInfo {
  ip: string;
  userAgent: string;
}

/** Wrong passwords in a row that lock an account, and for how long. */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

const lockedMessage = (until: Date) =>
  `Too many wrong passwords. This account is locked for ${Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000))} more minute(s). Please try again later or ask an administrator to reset the password.`;

/**
 * Counts a wrong password. The 5th in a row locks the account for 15 minutes, writes the activity log and
 * tells the staff managers (SECURITY notification). Returns the lock end when this attempt locked it.
 */
async function registerFailedLogin(
  user: { id: string; name: string; email: string },
  client: ClientInfo,
): Promise<Date | null> {
  const { failedLogins } = await prisma.user.update({
    where: { id: user.id },
    data: { failedLogins: { increment: 1 } },
    select: { failedLogins: true },
  });
  if (failedLogins < MAX_FAILED_LOGINS) return null;
  const until = new Date(Date.now() + LOCK_MINUTES * 60_000);
  // Only the request that reaches the limit locks (and reports) it, even when several arrive together.
  const locked = await prisma.user.updateMany({
    where: { id: user.id, failedLogins: { gte: MAX_FAILED_LOGINS } },
    data: { failedLogins: 0, lockedUntil: until },
  });
  if (locked.count === 0) return until;
  await transaction(async (tx) => {
    await logActivity(
      tx,
      user,
      'LOGIN_LOCKED',
      'staff',
      user.id,
      `${user.name} was locked out for ${LOCK_MINUTES} minutes after ${MAX_FAILED_LOGINS} wrong passwords (IP ${client.ip || 'unknown'})`,
    );
    await notify(tx, {
      type: 'SECURITY',
      title: `${user.name} was locked out`,
      message: `${MAX_FAILED_LOGINS} wrong passwords in a row for ${user.email}. If this was not them, reset the password.`,
      link: '/admin/staff',
    });
  });
  return until;
}

/** Compared against when the email is unknown, so both cases take the same time. */
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, env.BCRYPT_ROUNDS);
}

async function issueSession(
  user: { id: string; name: string; role: AuthSession['user']['role'] },
  remember: boolean,
  family: string,
  client: ClientInfo,
): Promise<SessionResponse> {
  const access = signAccessToken(user);
  const refreshToken = newRefreshToken();
  const refreshExpiresAt = new Date(Date.now() + refreshTtlMs(remember));
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      family,
      remember,
      expiresAt: refreshExpiresAt,
      ip: client.ip.slice(0, 100),
      userAgent: client.userAgent.slice(0, 300),
    },
  });
  const staff = (await loadStaffUser(prisma, user.id)) ?? fail(401, 'Your session has expired. Please sign in again.');
  return {
    accessToken: access.token,
    expiresAt: access.expiresAt.toISOString(),
    user: staff,
    refreshToken,
    refreshExpiresAt: refreshExpiresAt.toISOString(),
  };
}

export async function login(
  email: string,
  password: string,
  remember: boolean,
  client: ClientInfo,
): Promise<SessionResponse> {
  const user = await prisma.user.findUnique({ where: { email } });
  const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    // Locked: not even the right password works until the lock ends (or an administrator resets it).
    fail(429, lockedMessage(user.lockedUntil));
  }
  if (!user || !matches) {
    const lockedUntil = user ? await registerFailedLogin(user, client) : null;
    if (lockedUntil) fail(429, lockedMessage(lockedUntil));
    fail(401, 'Incorrect email or password.');
  }
  if (!user.isActive) {
    fail(403, 'This account has been deactivated. Please contact your administrator.');
  }
  await transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null },
    });
    await logActivity(tx, user, 'LOGIN', 'staff', user.id, `${user.name} signed in`);
  });
  return issueSession(user, remember, randomUUID(), client);
}

/**
 * Swaps a refresh token for a new access + refresh token (rotation). Using a token that was already
 * rotated means it was copied: the whole session family is revoked.
 */
/** How long a just-rotated refresh token is still accepted (concurrent refreshes from several tabs). */
const REUSE_GRACE_MS = 30_000;

async function isConcurrentRefresh(family: string, revokedAt: Date): Promise<boolean> {
  if (Date.now() - revokedAt.getTime() > REUSE_GRACE_MS) return false;
  const alive = await prisma.refreshToken.count({ where: { family, revokedAt: null, expiresAt: { gt: new Date() } } });
  return alive > 0;
}

export async function refresh(token: string, client: ClientInfo): Promise<SessionResponse> {
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(token) },
    include: { user: true },
  });
  const expired = 'Your session has expired. Please sign in again.';
  if (!stored) {
    fail(401, expired);
  }
  if (stored.expiresAt <= new Date() || !stored.user.isActive) {
    fail(401, expired);
  }
  if (stored.revokedAt) {
    // Two tabs refreshing with the same token at the same moment: the second one arrives just after
    // the rotation. Within the grace window, while the session is still alive, it gets its own token.
    if (await isConcurrentRefresh(stored.family, stored.revokedAt)) {
      return issueSession(stored.user, stored.remember, stored.family, client);
    }
    // Otherwise an old token was replayed: treat it as stolen and end the whole session.
    await prisma.refreshToken.updateMany({
      where: { family: stored.family, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    fail(401, expired);
  }
  await prisma.refreshToken.updateMany({
    where: { id: stored.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return issueSession(stored.user, stored.remember, stored.family, client);
}

/** Revokes the refresh token (when sent) and logs the sign-out. Never fails. */
export async function logout(user: Express.AuthUser | undefined, refreshToken: string | undefined): Promise<void> {
  if (refreshToken) {
    // Revoke the whole family: tokens issued to other tabs of this sign-in (concurrent refreshes) end
    // too, and no revoked token of it can use the refresh grace window afterwards.
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(refreshToken) },
      select: { family: true },
    });
    if (stored) {
      await prisma.refreshToken.updateMany({
        where: { family: stored.family, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }
  if (user) {
    await logActivity(prisma, user, 'LOGOUT', 'staff', user.id, `${user.name} signed out`);
  }
}

export async function me(user: Express.AuthUser) {
  return (await loadStaffUser(prisma, user.id)) ?? fail(401, 'Your session has expired. Please sign in again.');
}

export async function updateProfile(user: Express.AuthUser, update: ProfileUpdate) {
  await transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { name: update.name, phone: update.phone, avatar: update.avatar },
    });
    await logActivity(
      tx,
      { id: user.id, name: update.name },
      'STAFF_UPDATED',
      'staff',
      user.id,
      `${update.name} updated their profile`,
    );
  });
  return me(user);
}

/** Changes the password and signs out every other session (all refresh tokens are revoked). */
export async function changePassword(
  user: Express.AuthUser,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await bcrypt.compare(currentPassword, row.passwordHash))) {
    fail(422, 'Your current password is not correct.');
  }
  if (currentPassword === newPassword) {
    fail(422, 'Choose a password different from the current one.');
  }
  const passwordHash = await hashPassword(newPassword);
  await transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await logActivity(tx, user, 'STAFF_UPDATED', 'staff', user.id, `${user.name} changed their password`);
  });
}
