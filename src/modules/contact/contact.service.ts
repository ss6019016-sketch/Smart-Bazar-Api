import type {
  AdminContactMessage,
  ContactMessage,
  ContactMessageListQuery,
  ContactMessageUpdate,
  Page,
} from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { clampPage, pageWindow, toPage } from '../../utils/pagination.js';
import { logActivity, nextCounter, notify } from '../system/audit.js';

/** Stores a contact-form message, tells the content team, and returns its ticket number (T-000123). */
export async function send(message: Required<ContactMessage>, ip: string): Promise<{ ticketId: string }> {
  return transaction(async (tx) => {
    const ticketId = `T-${String(await nextCounter(tx, 'contact-ticket')).padStart(6, '0')}`;
    await tx.contactMessage.create({ data: { ...message, ticketId, ip: ip.slice(0, 100) } });
    // No phone number in the notification: it is listed to everyone with content.manage.
    await notify(tx, {
      type: 'CONTACT_MESSAGE',
      title: `New message ${ticketId}: ${message.subject.slice(0, 80)}`,
      message: `${message.name.split(/\s+/)[0]} wrote through the contact form.`,
      link: `/admin/messages?ticket=${ticketId}`,
    });
    return { ticketId };
  });
}

type Row = Prisma.ContactMessageGetPayload<object>;

function toAdmin(row: Row): AdminContactMessage {
  return {
    id: row.id,
    ticketId: row.ticketId,
    name: row.name,
    phone: row.phone,
    email: row.email,
    subject: row.subject,
    message: row.message,
    status: row.status,
    internalNote: row.internalNote,
    handledByName: row.handledByName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** GET /admin/contact-messages: newest first, filtered by status and a search over ticket, name, phone and subject. */
export async function list(
  query: ContactMessageListQuery,
): Promise<Page<AdminContactMessage> & { counts: Record<string, number> }> {
  const words = (query.search ?? '').trim().split(/\s+/).filter(Boolean);
  const where: Prisma.ContactMessageWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    AND: words.map((word) => ({
      OR: [
        { ticketId: { contains: word, mode: 'insensitive' } },
        { name: { contains: word, mode: 'insensitive' } },
        { phone: { contains: word } },
        { email: { contains: word, mode: 'insensitive' } },
        { subject: { contains: word, mode: 'insensitive' } },
      ],
    })),
  };
  const window = pageWindow(query.page, query.pageSize);
  const [total, grouped] = await Promise.all([
    prisma.contactMessage.count({ where }),
    prisma.contactMessage.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const page = clampPage(total, window.page, window.pageSize);
  const rows = await prisma.contactMessage.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * window.pageSize,
    take: window.pageSize,
  });
  const counts = Object.fromEntries(grouped.map((g) => [g.status, g._count._all]));
  return { ...toPage(rows.map(toAdmin), total, page, window.pageSize), counts };
}

/** PATCH /admin/contact-messages/:id: status and the internal note. */
export async function update(
  actor: Express.AuthUser,
  id: string,
  input: ContactMessageUpdate,
): Promise<AdminContactMessage> {
  return transaction(async (tx) => {
    const existing = (await tx.contactMessage.findUnique({ where: { id } })) ?? fail(404, 'Message not found');
    const row = await tx.contactMessage.update({
      where: { id },
      data: { status: input.status, internalNote: input.internalNote, handledByName: actor.name },
    });
    if (existing.status !== input.status) {
      await logActivity(
        tx,
        actor,
        'CONTENT_UPDATED',
        'contact',
        row.ticketId,
        `Marked message ${row.ticketId} as ${input.status.toLowerCase()}`,
      );
    }
    return toAdmin(row);
  });
}
