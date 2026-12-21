import type {
  Customer,
  CustomerListQuery,
  CustomerLookup,
  CustomerProfile,
  CustomerSummary,
  CustomerTag,
  CustomerUpdate,
  DuplicateGroup,
  DocumentKind,
  Page,
} from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction, type Db } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { compareValues, paginateInMemory, pageWindow } from '../../utils/pagination.js';
import { normaliseCnic, normalisePhone } from '../../utils/text.js';
import { ensureInstallmentStatuses } from '../finance/installment-status.js';
import { logActivity } from '../system/audit.js';
import { matchesFor } from './customer-match.js';
import { documentUrl } from '../uploads/document-url.js';

const customerInclude = { notes: { orderBy: { at: 'desc' } } } satisfies Prisma.CustomerInclude;
type CustomerRow = Prisma.CustomerGetPayload<{ include: typeof customerInclude }>;

const CLOSED_FOR_TOTALS = ['CANCELLED', 'REJECTED', 'RETURNED'] as const;

export function toCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    fullName: row.fullName,
    phone: row.phone,
    cnic: row.cnic,
    city: row.city,
    address: row.address,
    tags: row.tags as CustomerTag[],
    notes: row.notes.map((n) => ({ id: n.id, at: n.at.toISOString(), authorName: n.authorName, text: n.text })),
    createdAt: row.createdAt.toISOString(),
  };
}

/** Adds the order and payment figures to customers (one grouped query per figure). */
async function summarise(db: Db, rows: CustomerRow[]): Promise<CustomerSummary[]> {
  if (!rows.length) return [];
  await ensureInstallmentStatuses(db);
  const ids = rows.map((r) => r.id);
  const [orders, live, payments, overdue] = await Promise.all([
    db.order.groupBy({
      by: ['customerId'],
      where: { customerId: { in: ids } },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
    db.order.groupBy({
      by: ['customerId'],
      where: { customerId: { in: ids }, status: { notIn: [...CLOSED_FOR_TOTALS] } },
      _sum: { total: true, deliveryCharge: true },
    }),
    db.payment.groupBy({ by: ['customerId'], where: { customerId: { in: ids } }, _sum: { amount: true } }),
    db.installment.groupBy({
      by: ['customerId'],
      where: { customerId: { in: ids }, status: 'OVERDUE' },
      _sum: { amount: true, lateFee: true, paidAmount: true },
    }),
  ]);
  const index = <T extends { customerId: string }>(list: T[]) => new Map(list.map((item) => [item.customerId, item]));
  const [o, l, p, d] = [index(orders), index(live), index(payments), index(overdue)];
  return rows.map((row) => {
    const totalSpent = (l.get(row.id)?._sum.total ?? 0) + (l.get(row.id)?._sum.deliveryCharge ?? 0);
    const paid = p.get(row.id)?._sum.amount ?? 0;
    const late = d.get(row.id)?._sum;
    return {
      ...toCustomer(row),
      orderCount: o.get(row.id)?._count._all ?? 0,
      totalSpent,
      paid,
      outstanding: Math.max(0, totalSpent - paid),
      overdue: late ? (late.amount ?? 0) + (late.lateFee ?? 0) - (late.paidAmount ?? 0) : 0,
      lastOrderAt: o.get(row.id)?._max.createdAt?.toISOString() ?? null,
    };
  });
}

function listWhere(query: CustomerListQuery): Prisma.CustomerWhereInput {
  const words = (query.search ?? '').trim().split(/\s+/).filter(Boolean);
  return {
    deletedAt: null,
    ...(query.tag ? { tags: { has: query.tag } } : {}),
    ...(query.city ? { city: query.city } : {}),
    AND: words.map((word) => ({
      OR: [
        { fullName: { contains: word, mode: 'insensitive' } },
        { phone: { contains: normalisePhone(word) || word } },
        { cnic: { contains: /^\d{13}$/.test(word) ? normaliseCnic(word) : word } },
        { city: { contains: word, mode: 'insensitive' } },
      ],
    })),
  };
}

const SORT_FIELDS = new Set([
  'fullName',
  'city',
  'orderCount',
  'totalSpent',
  'outstanding',
  'paid',
  'overdue',
  'lastOrderAt',
  'createdAt',
]);

/**
 * GET /admin/customers. The figures are computed per customer, so the matching customers are
 * summarised and then sorted and paged (fine for tens of thousands of customers).
 */
async function sorted(query: CustomerListQuery): Promise<CustomerSummary[]> {
  const rows = await prisma.customer.findMany({ where: listWhere(query), include: customerInclude });
  const summaries = await summarise(prisma, rows);
  const sort =
    query.sort && SORT_FIELDS.has(query.sort.field) ? query.sort : { field: 'lastOrderAt', dir: 'desc' as const };
  const key = sort.field as keyof CustomerSummary;
  const direction = sort.dir === 'asc' ? 1 : -1;
  return summaries.sort((a, b) => {
    const av = a[key] as string | number | null;
    const bv = b[key] as string | number | null;
    // Nulls stay last in both directions.
    if (av === null || bv === null) return compareValues(av, bv);
    return compareValues(av, bv) * direction || a.id.localeCompare(b.id);
  });
}

export async function list(query: CustomerListQuery): Promise<Page<CustomerSummary>> {
  const window = pageWindow(query.page, query.pageSize);
  return paginateInMemory(await sorted(query), window.page, window.pageSize);
}

export function exportAll(query: CustomerListQuery): Promise<CustomerSummary[]> {
  return sorted(query);
}

export async function profile(id: string): Promise<CustomerProfile> {
  const row =
    (await prisma.customer.findFirst({ where: { id, deletedAt: null }, include: customerInclude })) ??
    fail(404, 'Customer not found');
  const [summary] = await summarise(prisma, [row]);
  const documents = await prisma.document.findMany({
    where: { deletedAt: null, order: { customerId: id } },
    include: { order: { select: { orderNumber: true } } },
    orderBy: { uploadedAt: 'asc' },
  });
  const duplicates = await matchesFor(prisma, row.phone, row.cnic, id);
  return {
    ...summary!,
    documents: documents.map((d) => ({
      id: d.id,
      kind: d.kind as DocumentKind,
      name: d.name,
      url: documentUrl(d),
      uploadedAt: d.uploadedAt.toISOString(),
      uploadedBy: d.uploadedBy,
      orderNumber: d.order.orderNumber,
    })),
    duplicates: duplicates.map((c) => toCustomer({ ...c, notes: [] })),
  };
}

/** GET /admin/customers/lookup: warnings on the new-order form (existing customer, same CNIC elsewhere). */
export async function lookup(phone: string, cnic: string): Promise<CustomerLookup> {
  const normalised = normalisePhone(phone);
  const cnicKey = cnic ? normaliseCnic(cnic) : '';
  const row = normalised
    ? await prisma.customer.findFirst({
        where: { phone: normalised, deletedAt: null },
        include: customerInclude,
        orderBy: { createdAt: 'asc' },
      })
    : null;
  const [customer] = row ? await summarise(prisma, [row]) : [null];
  const matches = await matchesFor(prisma, normalised, cnicKey, row?.id ?? '');
  return { customer: customer ?? null, matches: matches.map((c) => toCustomer({ ...c, notes: [] })) };
}

export async function update(actor: Express.AuthUser, id: string, update: CustomerUpdate): Promise<CustomerProfile> {
  await transaction(async (tx) => {
    const existing =
      (await tx.customer.findFirst({ where: { id, deletedAt: null } })) ?? fail(404, 'Customer not found');
    // A blacklisted customer cannot also be a "good payer".
    const tags = [
      ...new Set(update.tags.includes('BLACKLISTED') ? update.tags.filter((t) => t !== 'GOOD_PAYER') : update.tags),
    ];
    await tx.customer.update({
      where: { id },
      data: {
        fullName: update.fullName,
        phone: update.phone,
        cnic: update.cnic,
        city: update.city,
        address: update.address,
        tags,
      },
    });
    const tagChange = [...tags].sort().join() !== [...existing.tags].sort().join();
    await logActivity(
      tx,
      actor,
      'CUSTOMER_UPDATED',
      'customer',
      id,
      tagChange
        ? `Tagged ${update.fullName}: ${tags.join(', ').toLowerCase() || 'no tags'}`
        : `Updated ${update.fullName}`,
    );
  });
  return profile(id);
}

export async function addNote(actor: Express.AuthUser, id: string, text: string): Promise<CustomerProfile> {
  await transaction(async (tx) => {
    const customer =
      (await tx.customer.findFirst({ where: { id, deletedAt: null } })) ?? fail(404, 'Customer not found');
    await tx.customerNote.create({ data: { customerId: id, authorId: actor.id, authorName: actor.name, text } });
    await logActivity(tx, actor, 'CUSTOMER_UPDATED', 'customer', id, `Added a note to ${customer.fullName}`);
  });
  return profile(id);
}

/** Groups of customers that share a phone or a CNIC. */
export async function duplicates(): Promise<DuplicateGroup[]> {
  const [phones, cnics] = await Promise.all([
    prisma.customer.groupBy({ by: ['phone'], where: { deletedAt: null }, having: { phone: { _count: { gt: 1 } } } }),
    prisma.customer.groupBy({
      by: ['cnic'],
      where: { deletedAt: null, cnic: { not: '' } },
      having: { cnic: { _count: { gt: 1 } } },
    }),
  ]);
  const load = async (where: Prisma.CustomerWhereInput) =>
    (
      await prisma.customer.findMany({
        where: { ...where, deletedAt: null },
        include: customerInclude,
        orderBy: { createdAt: 'asc' },
      })
    ).map(toCustomer);
  const groups: DuplicateGroup[] = [];
  for (const { phone } of phones) groups.push({ key: phone, matchedOn: 'phone', customers: await load({ phone }) });
  for (const { cnic } of cnics) groups.push({ key: cnic, matchedOn: 'cnic', customers: await load({ cnic }) });
  return groups;
}

/** Moves the orders, installments, payments and notes of `sourceId` to `targetId`, then soft-deletes the source. */
export async function merge(actor: Express.AuthUser, targetId: string, sourceId: string): Promise<CustomerProfile> {
  if (targetId === sourceId) fail(422, 'Choose two different customers.');
  await transaction(async (tx) => {
    const target =
      (await tx.customer.findFirst({ where: { id: targetId, deletedAt: null } })) ?? fail(404, 'Customer not found');
    const source =
      (await tx.customer.findFirst({ where: { id: sourceId, deletedAt: null } })) ?? fail(404, 'Customer not found');
    await tx.customer.update({
      where: { id: targetId },
      data: {
        cnic: target.cnic || source.cnic,
        tags: [...new Set([...target.tags, ...source.tags])],
        createdAt: target.createdAt < source.createdAt ? target.createdAt : source.createdAt,
      },
    });
    const moved = await tx.order.findMany({ where: { customerId: sourceId }, select: { id: true, flags: true } });
    for (const order of moved) {
      await tx.order.update({
        where: { id: order.id },
        data: { customerId: targetId, flags: order.flags.filter((f) => f !== 'DUPLICATE_CUSTOMER') },
      });
    }
    await tx.installment.updateMany({ where: { customerId: sourceId }, data: { customerId: targetId } });
    await tx.payment.updateMany({ where: { customerId: sourceId }, data: { customerId: targetId } });
    await tx.customerNote.updateMany({ where: { customerId: sourceId }, data: { customerId: targetId } });
    await tx.customer.update({ where: { id: sourceId }, data: { deletedAt: new Date(), mergedIntoId: targetId } });
    await logActivity(
      tx,
      actor,
      'CUSTOMER_UPDATED',
      'customer',
      targetId,
      `Merged ${source.fullName} (${source.phone}) into ${target.fullName}`,
    );
  });
  return profile(targetId);
}
