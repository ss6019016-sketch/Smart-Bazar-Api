import { randomInt } from 'node:crypto';
import {
  ROLES,
  type StaffCreateRequest,
  type StaffOption,
  type StaffUpdateRequest,
  type StaffUser,
} from '../../contracts/index.js';
import { prisma, transaction } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { hashPassword } from '../auth/auth.service.js';
import { logActivity } from '../system/audit.js';
import { assignedCounts, loadStaffUser, staffSelect, toStaffUser } from './staff.mapper.js';

const roleLabel = (role: string) => role.replace(/_/g, ' ').toLowerCase();

export async function options(): Promise<StaffOption[]> {
  const rows = await prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, name: true, role: true },
    orderBy: { name: 'asc' },
  });
  return rows;
}

export async function list(): Promise<StaffUser[]> {
  const rows = await prisma.user.findMany({ select: staffSelect });
  const counts = await assignedCounts(prisma);
  return rows
    .map((row) => toStaffUser(row, counts.get(row.id) ?? 0))
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
}

async function assertEmailFree(email: string, exceptId: string | null): Promise<void> {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing && existing.id !== exceptId) {
    fail(409, 'Another staff member already uses this email.');
  }
}

export async function create(actor: Express.AuthUser, request: StaffCreateRequest): Promise<StaffUser> {
  await assertEmailFree(request.email, null);
  const passwordHash = await hashPassword(request.password);
  const user = await transaction(async (tx) => {
    const created = await tx.user.create({
      data: { name: request.name, email: request.email, phone: request.phone, role: request.role, passwordHash },
      select: staffSelect,
    });
    await logActivity(
      tx,
      actor,
      'STAFF_UPDATED',
      'staff',
      created.id,
      `Added ${created.name} as ${roleLabel(created.role)}`,
    );
    return created;
  });
  return toStaffUser(user, 0);
}

export async function update(actor: Express.AuthUser, id: string, request: StaffUpdateRequest): Promise<StaffUser> {
  const existing = (await prisma.user.findUnique({ where: { id } })) ?? fail(404, 'Staff member not found');
  await assertEmailFree(request.email, id);
  if (id === actor.id && (!request.isActive || request.role !== existing.role)) {
    fail(422, 'You cannot deactivate yourself or change your own role.');
  }
  await transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: {
        name: request.name,
        email: request.email,
        phone: request.phone,
        role: request.role,
        isActive: request.isActive,
      },
    });
    if (!request.isActive && existing.isActive) {
      // Sign them out everywhere and hand their open orders back to the queue.
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.order.updateMany({ where: { assignedToId: id }, data: { assignedToId: null } });
    }
    const summary =
      existing.isActive !== request.isActive
        ? `${request.isActive ? 'Re-activated' : 'Deactivated'} ${request.name}`
        : existing.role !== request.role
          ? `Changed the role of ${request.name} to ${roleLabel(request.role)}`
          : `Updated ${request.name}`;
    await logActivity(tx, actor, 'STAFF_UPDATED', 'staff', id, summary);
  });
  return (await loadStaffUser(prisma, id)) ?? fail(404, 'Staff member not found');
}

/** Sets a random temporary password, signs the user out everywhere and returns the password once. */
export async function resetPassword(actor: Express.AuthUser, id: string): Promise<{ temporaryPassword: string }> {
  const user =
    (await prisma.user.findUnique({ where: { id }, select: { id: true, name: true } })) ??
    fail(404, 'Staff member not found');
  const temporaryPassword = `Temp@${randomInt(100000, 999999)}`;
  const passwordHash = await hashPassword(temporaryPassword);
  await transaction(async (tx) => {
    // A new password also lifts a sign-in lock.
    await tx.user.update({ where: { id }, data: { passwordHash, failedLogins: 0, lockedUntil: null } });
    await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await logActivity(tx, actor, 'STAFF_UPDATED', 'staff', id, `Reset the password of ${user.name}`);
  });
  return { temporaryPassword };
}
