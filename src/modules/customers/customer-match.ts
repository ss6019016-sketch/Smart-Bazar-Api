import type { Customer } from '../../generated/prisma/client.js';
import type { Db, Tx } from '../../prisma/client.js';

export interface OrderCustomerData {
  fullName: string;
  phone: string;
  cnic: string;
  city: string;
  address: string;
}

/** Other (not merged) customers that share the phone or the CNIC. */
export async function matchesFor(tx: Db, phone: string, cnic: string, excludeId: string): Promise<Customer[]> {
  return tx.customer.findMany({
    where: {
      deletedAt: null,
      id: { not: excludeId },
      OR: [...(phone ? [{ phone }] : []), ...(cnic ? [{ cnic }] : [])],
    },
    orderBy: { createdAt: 'asc' },
  });
}

/**
 * Finds the customer of a new order by phone, then by CNIC, and refreshes their city and address;
 * creates a new customer when neither matches. Returns the other customers that look like the same
 * person, for the DUPLICATE_CUSTOMER flag.
 */
export async function upsertFromOrder(
  tx: Tx,
  data: OrderCustomerData,
): Promise<{ customer: Customer; duplicates: Customer[] }> {
  const existing =
    (await tx.customer.findFirst({ where: { phone: data.phone, deletedAt: null }, orderBy: { createdAt: 'asc' } })) ??
    (data.cnic
      ? await tx.customer.findFirst({ where: { cnic: data.cnic, deletedAt: null }, orderBy: { createdAt: 'asc' } })
      : null);
  const customer = existing
    ? await tx.customer.update({
        where: { id: existing.id },
        data: { cnic: existing.cnic || data.cnic, city: data.city, address: data.address },
      })
    : await tx.customer.create({
        data: { fullName: data.fullName, phone: data.phone, cnic: data.cnic, city: data.city, address: data.address },
      });
  return { customer, duplicates: await matchesFor(tx, customer.phone, customer.cnic, customer.id) };
}

/** True when any customer with this phone or CNIC is blacklisted. */
export async function isBlacklisted(tx: Tx, phone: string, cnic: string): Promise<boolean> {
  const count = await tx.customer.count({
    where: { tags: { has: 'BLACKLISTED' }, OR: [{ phone }, ...(cnic ? [{ cnic }] : [])] },
  });
  return count > 0;
}
