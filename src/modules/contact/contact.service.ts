import type { ContactMessage } from '../../contracts/index.js';
import { transaction } from '../../prisma/client.js';
import { nextCounter } from '../system/audit.js';

/** Stores a contact-form message and returns its ticket number (T-000123). */
export async function send(message: Required<ContactMessage>, ip: string): Promise<{ ticketId: string }> {
  return transaction(async (tx) => {
    const ticketId = `T-${String(await nextCounter(tx, 'contact-ticket')).padStart(6, '0')}`;
    await tx.contactMessage.create({ data: { ...message, ticketId, ip: ip.slice(0, 100) } });
    return { ticketId };
  });
}
