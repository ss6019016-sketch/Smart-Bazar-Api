import type { Customer } from '../../generated/prisma/client.js';
import type { Db, Tx } from '../../prisma/client.js';

export interface OrderCustomerData {
  fullName: string;
  phone: string;
  cnic: string;
  city: string;
  address: string;
}

const normalise = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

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
 * Finds the customer of a new order by phone, then by CNIC, or creates one when neither matches.
 * Returns the other customers that look like the same person (DUPLICATE_CUSTOMER flag).
 *
 * Staff orders (`trusted`) refresh the profile's city and address. Website orders never do: anyone can
 * type someone else's phone number, so a different address stays on the order only and
 * `addressChanged` asks the verification officer to confirm it (ADDRESS_CHANGED flag).
 */
export async function upsertFromOrder(
  tx: Tx,
  data: OrderCustomerData,
  trusted = true,
): Promise<{ customer: Customer; duplicates: Customer[]; addressChanged: boolean }> {
  const existing =
    (await tx.customer.findFirst({ where: { phone: data.phone, deletedAt: null }, orderBy: { createdAt: 'asc' } })) ??
    (data.cnic
      ? await tx.customer.findFirst({ where: { cnic: data.cnic, deletedAt: null }, orderBy: { createdAt: 'asc' } })
      : null);
  const same = (a: string, b: string) => normalise(a) === normalise(b);
  const addressChanged = existing !== null && !(same(existing.city, data.city) && same(existing.address, data.address));
  const customer = existing
    ? await tx.customer.update({
        where: { id: existing.id },
        data: trusted
          ? { cnic: existing.cnic || data.cnic, city: data.city, address: data.address }
          : { cnic: existing.cnic || data.cnic },
      })
    : await tx.customer.create({
        data: { fullName: data.fullName, phone: data.phone, cnic: data.cnic, city: data.city, address: data.address },
      });
  return {
    customer,
    duplicates: await matchesFor(tx, customer.phone, customer.cnic, customer.id),
    addressChanged: addressChanged && !trusted,
  };
}

/** True when any customer with this phone or CNIC is blacklisted. */
export async function isBlacklisted(tx: Tx, phone: string, cnic: string): Promise<boolean> {
  const count = await tx.customer.count({
    where: { tags: { has: 'BLACKLISTED' }, OR: [{ phone }, ...(cnic ? [{ cnic }] : [])] },
  });
  return count > 0;
}
