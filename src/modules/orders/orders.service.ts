import {
  ORDER_STATUSES,
  type AdminCreateOrderRequest,
  type AdminOrder,
  type BulkResult,
  type CallLogInput,
  type CreateOrderRequest,
  type InstallmentPlan,
  type Order,
  type OrderDocumentInput,
  type OrderFlag,
  type OrderListQuery,
  type OrderSource,
  type OrderStatus,
  type OrderStatusChange,
  type OrderStatusCounts,
  type Page,
  type VerificationUpdate,
} from '../../contracts/index.js';
import { STATUS_NOTES, VERIFICATION_OPEN, deliveryChargeFor } from '../../domain/rules.js';
import { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction, type Tx } from '../../prisma/client.js';
import { addDays, endOfDayExclusive, startOfDay, toDateKey, toDbDate } from '../../utils/dates.js';
import { fail } from '../../utils/http-error.js';
import { customizePlan } from '../../utils/installment.js';
import { clampPage, pageWindow, toPage } from '../../utils/pagination.js';
import { normaliseCnic } from '../../utils/text.js';
import { createViewToken, sameToken } from './view-token.js';
import { isBlacklisted, upsertFromOrder } from '../customers/customer-match.js';
import { getSettings } from '../settings/settings.service.js';
import { type Actor, logActivity, notify } from '../system/audit.js';
import { orderInclude, toAdminOrder, toPublicOrder, type OrderRow } from './order.mapper.js';
import { uniqueOrderNumber } from './order-number.js';
import { applyStatus, findOrder, type WorkflowActor } from './workflow.js';
import { availableOf } from '../inventory/stock.js';

// ================================================================ placing orders

const lineProductInclude = {
  installmentPlans: true,
  brand: true,
  category: true,
  images: { orderBy: { position: 'asc' }, take: 1 },
} satisfies Prisma.ProductInclude;
type LineProduct = Prisma.ProductGetPayload<{ include: typeof lineProductInclude }>;

/**
 * Builds and stores a new order. Prices, plans, advance, monthly amounts, totals and the delivery
 * charge are all taken from the database and the settings: the client only sends product ids,
 * quantities, tenures and the advance it wants (clamped to the plan's allowed range).
 */
async function buildOrder(
  tx: Tx,
  request: CreateOrderRequest,
  source: OrderSource,
  actor: Actor | null,
  assignedTo: string | null,
): Promise<OrderRow> {
  const settings = await getSettings(tx);
  const cnic = request.customer.cnic ? normaliseCnic(request.customer.cnic) : '';

  // Same product twice is one line with the quantities added up (stock is checked on the total).
  const wanted = new Map<string, CreateOrderRequest['items'][number]>();
  for (const line of request.items) {
    const previous = wanted.get(line.productId);
    wanted.set(line.productId, previous ? { ...line, quantity: previous.quantity + line.quantity } : line);
  }

  const lines: { product: LineProduct; quantity: number; plan: InstallmentPlan }[] = [];
  for (const line of wanted.values()) {
    const product = await tx.product.findFirst({
      where: { id: line.productId, deletedAt: null },
      include: lineProductInclude,
    });
    const plan = product?.installmentPlans.find((p) => p.tenureMonths === line.tenureMonths);
    if (!product || !plan || !product.isActive || !product.category.isActive || availableOf(product) < line.quantity) {
      fail(422, `${product?.name ?? 'A product'} is no longer available on this plan.`);
    }
    if (line.advance > product.price) {
      fail(422, `The advance for ${product.name} cannot be more than its price.`);
    }
    const chosen = customizePlan(plan, line.advance);
    lines.push({ product, quantity: line.quantity, plan: chosen });
  }

  const staff = assignedTo
    ? await tx.user.findFirst({ where: { id: assignedTo, isActive: true }, select: { id: true } })
    : null;
  if (assignedTo && !staff) fail(422, 'Choose an active staff member.');

  const now = new Date();
  const orderNumber = await uniqueOrderNumber(tx, now);
  const customerData = {
    fullName: request.customer.fullName,
    phone: request.customer.phone,
    cnic,
    city: request.customer.city,
    address: request.customer.address,
  };
  const { customer, duplicates, addressChanged } = await upsertFromOrder(tx, customerData, Boolean(actor));
  const flags: OrderFlag[] = [];
  const blacklisted = customer.tags.includes('BLACKLISTED') || (await isBlacklisted(tx, customer.phone, cnic));
  if (blacklisted) flags.push('BLACKLISTED_CUSTOMER');
  if (duplicates.length) flags.push('DUPLICATE_CUSTOMER');
  if (addressChanged) flags.push('ADDRESS_CHANGED');

  const sum = (pick: (l: (typeof lines)[number]) => number) => lines.reduce((total, l) => total + pick(l), 0);
  const notes = request.customer.notes?.trim() ?? '';
  const order = await tx.order.create({
    data: {
      orderNumber,
      viewToken: createViewToken(),
      status: 'PLACED',
      source,
      customerId: customer.id,
      customerName: customerData.fullName,
      customerPhone: customerData.phone,
      customerCnic: cnic || null,
      customerCity: customerData.city,
      customerAddress: customerData.address,
      customerNotes: notes || null,
      advance: sum((l) => l.plan.advance * l.quantity),
      monthly: sum((l) => l.plan.monthly * l.quantity),
      total: sum((l) => l.plan.total * l.quantity),
      deliveryCharge: deliveryChargeFor(customerData.city, settings.deliveryCities),
      estimatedDelivery: toDbDate(toDateKey(addDays(now, 3))),
      assignedToId: staff?.id ?? null,
      flags,
      createdAt: now,
      items: {
        create: lines.map((l, position) => ({
          productId: l.product.id,
          slug: l.product.slug,
          name: l.product.name,
          brand: l.product.brand.name,
          categorySlug: l.product.category.slug,
          image: l.product.images[0]?.src ?? '',
          price: l.product.price,
          quantity: l.quantity,
          tenureMonths: l.plan.tenureMonths,
          advance: l.plan.advance,
          monthly: l.plan.monthly,
          total: l.plan.total,
          position,
        })),
      },
      history: {
        create: {
          status: 'PLACED',
          at: now,
          note: actor ? `Order taken by ${actor.name} (${source.toLowerCase()}).` : STATUS_NOTES.PLACED,
          byName: actor?.name ?? 'Customer',
          byId: actor?.id ?? null,
        },
      },
      notes: notes ? { create: { at: now, authorName: 'Customer', text: notes } } : undefined,
      verification: { create: {} },
    },
    include: orderInclude,
  });

  await logActivity(
    tx,
    actor,
    'ORDER_CREATED',
    'order',
    orderNumber,
    actor ? `Created ${source.toLowerCase()} order ${orderNumber}` : `New website order ${orderNumber}`,
  );
  await notify(tx, {
    type: 'NEW_ORDER',
    title: `New order ${orderNumber}`,
    message: `${customer.fullName} (${customer.city}) ordered ${lines.map((l) => l.product.name).join(', ')}.`,
    link: `/admin/orders/${orderNumber}`,
  });
  if (blacklisted) {
    await notify(tx, {
      type: 'BLACKLIST',
      title: `Blacklisted customer placed ${orderNumber}`,
      message: `${customer.fullName} (${customer.city}) is on the blacklist. Review the customer profile before calling.`,
      link: `/admin/orders/${orderNumber}`,
    });
  }
  return order;
}

/** POST /orders (public checkout). */
export async function placeOrder(request: CreateOrderRequest): Promise<Order> {
  const row = await transaction((tx) => buildOrder(tx, request, 'WEBSITE', null, null));
  // The token is returned once, here, so only the browser that placed the order can open its success page.
  return { ...toPublicOrder(row), viewToken: row.viewToken ?? undefined };
}

/**
 * GET /orders/:orderNumber with header X-Order-Token (order success page): the customer-safe view. The order number alone is
 * guessable, so the view token from POST /orders is required; unknown order, missing token and wrong token
 * all get the same 404.
 */
export async function publicOrder(orderNumber: string, token: string): Promise<Order> {
  const order = await prisma.order.findUnique({
    where: { orderNumber: orderNumber.trim().toUpperCase() },
    include: orderInclude,
  });
  if (!order || !sameToken(order.viewToken, token)) fail(404, 'Order not found');
  return toPublicOrder(order);
}

/** POST /orders/track: same 404 whether the number is unknown or the phone does not match. */
export async function track(orderNumber: string, phone: string): Promise<Order> {
  const order = await prisma.order.findFirst({ where: { orderNumber, customerPhone: phone }, include: orderInclude });
  return order ? toPublicOrder(order) : fail(404, 'No order matches this order number and phone number.');
}

// ================================================================ admin: reading

function searchWhere(search: string | undefined): Prisma.OrderWhereInput[] {
  return (search ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const cnic = /^\d{13}$/.test(word) ? normaliseCnic(word) : word;
      return {
        OR: [
          { orderNumber: { contains: word, mode: 'insensitive' } },
          { customerName: { contains: word, mode: 'insensitive' } },
          { customerPhone: { contains: word.replace(/\D/g, '') || word } },
          { customerCnic: { contains: cnic } },
        ],
      };
    });
}

/** Filters of the order list (every filter except the status). */
function filterWhere(query: OrderListQuery): Prisma.OrderWhereInput {
  return {
    ...(query.city ? { customerCity: query.city } : {}),
    ...(query.source ? { source: query.source } : {}),
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.assignedTo ? { assignedToId: query.assignedTo === 'unassigned' ? null : query.assignedTo } : {}),
    createdAt: {
      ...(query.from ? { gte: startOfDay(query.from) } : {}),
      ...(query.to ? { lt: endOfDayExclusive(query.to) } : {}),
    },
    AND: [
      ...searchWhere(query.search),
      ...(query.category ? [{ items: { some: { categorySlug: query.category } } }] : []),
      ...(query.tenure ? [{ items: { some: { tenureMonths: Number(query.tenure) } } }] : []),
    ],
  };
}

const SORTS: Record<string, (dir: 'asc' | 'desc') => Prisma.OrderOrderByWithRelationInput> = {
  orderNumber: (dir) => ({ orderNumber: dir }),
  createdAt: (dir) => ({ createdAt: dir }),
  'customer.fullName': (dir) => ({ customerName: dir }),
  'customer.city': (dir) => ({ customerCity: dir }),
  status: (dir) => ({ status: dir }),
  assignedToName: (dir) => ({ assignedTo: { name: dir } }),
  'totals.total': (dir) => ({ total: dir }),
};

function orderBy(query: OrderListQuery): Prisma.OrderOrderByWithRelationInput[] {
  const sort = query.sort && SORTS[query.sort.field] ? query.sort : { field: 'createdAt', dir: 'desc' as const };
  return [SORTS[sort.field]!(sort.dir), { id: 'asc' }];
}

export async function list(query: OrderListQuery): Promise<Page<AdminOrder>> {
  const where = { ...filterWhere(query), ...(query.status ? { status: query.status } : {}) };
  const window = pageWindow(query.page, query.pageSize);
  const total = await prisma.order.count({ where });
  const page = clampPage(total, window.page, window.pageSize);
  const rows = await prisma.order.findMany({
    where,
    include: orderInclude,
    orderBy: orderBy(query),
    skip: (page - 1) * window.pageSize,
    take: window.pageSize,
  });
  return toPage(rows.map(toAdminOrder), total, page, window.pageSize);
}

/** Counters of the status tabs (same filters, any status). */
export async function counts(query: OrderListQuery): Promise<OrderStatusCounts> {
  const groups = await prisma.order.groupBy({ by: ['status'], where: filterWhere(query), _count: { _all: true } });
  const result = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  for (const group of groups) result[group.status] = group._count._all;
  return { ...result, ALL: Object.values(result).reduce((a, b) => a + b, 0) };
}

/** Every matching order (capped at 20,000) for CSV / Excel export. */
export async function exportAll(query: OrderListQuery): Promise<AdminOrder[]> {
  const where = { ...filterWhere(query), ...(query.status ? { status: query.status } : {}) };
  const rows = await prisma.order.findMany({ where, include: orderInclude, orderBy: orderBy(query), take: 20_000 });
  return rows.map(toAdminOrder);
}

export async function get(orderNumber: string): Promise<AdminOrder> {
  return toAdminOrder(await findOrder(prisma, orderNumber));
}

// ================================================================ admin: writing

export async function create(actor: Express.AuthUser, request: AdminCreateOrderRequest): Promise<AdminOrder> {
  return toAdminOrder(await transaction((tx) => buildOrder(tx, request, request.source, actor, request.assignedTo)));
}

export async function changeStatus(
  actor: WorkflowActor,
  orderNumber: string,
  change: OrderStatusChange,
): Promise<AdminOrder> {
  await transaction(async (tx) => applyStatus(tx, await findOrder(tx, orderNumber), change, actor));
  return get(orderNumber);
}

/** The same rules for each order, each in its own transaction: one failure does not stop the rest. */
export async function bulkStatus(
  actor: WorkflowActor,
  orderNumbers: string[],
  change: OrderStatusChange,
): Promise<BulkResult> {
  const result: BulkResult = { updated: 0, failed: [] };
  for (const orderNumber of [...new Set(orderNumbers)]) {
    try {
      await transaction(async (tx) => applyStatus(tx, await findOrder(tx, orderNumber), change, actor));
      result.updated++;
    } catch (error) {
      result.failed.push({ orderNumber, reason: error instanceof Error ? error.message : 'Failed' });
    }
  }
  return result;
}

export async function assign(
  actor: Express.AuthUser,
  orderNumbers: string[],
  staffId: string | null,
): Promise<BulkResult> {
  return transaction(async (tx) => {
    const staff = staffId
      ? ((await tx.user.findFirst({ where: { id: staffId, isActive: true }, select: { id: true, name: true } })) ??
        fail(422, 'Choose an active staff member.'))
      : null;
    const numbers = [...new Set(orderNumbers)];
    const found = await tx.order.findMany({ where: { orderNumber: { in: numbers } }, select: { orderNumber: true } });
    const known = new Set(found.map((o) => o.orderNumber));
    const { count } = await tx.order.updateMany({
      where: { orderNumber: { in: [...known] } },
      data: { assignedToId: staff?.id ?? null },
    });
    await logActivity(
      tx,
      actor,
      'ORDER_ASSIGNED',
      'order',
      numbers.join(',').slice(0, 1000),
      staff ? `Assigned ${count} order(s) to ${staff.name}` : `Unassigned ${count} order(s)`,
    );
    return {
      updated: count,
      failed: numbers.filter((n) => !known.has(n)).map((orderNumber) => ({ orderNumber, reason: 'Order not found' })),
    };
  });
}

function assertOpenForVerification(order: OrderRow): void {
  if (!VERIFICATION_OPEN.includes(order.status)) {
    fail(422, `Verification is closed: the order is ${order.status.replace(/_/g, ' ').toLowerCase()}.`);
  }
}

export async function updateVerification(
  actor: Express.AuthUser,
  orderNumber: string,
  update: VerificationUpdate,
): Promise<AdminOrder> {
  await transaction(async (tx) => {
    const order = await findOrder(tx, orderNumber);
    assertOpenForVerification(order);
    const guarantor = update.reference ? (update.reference as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
    await tx.verificationChecklist.upsert({
      where: { orderId: order.id },
      create: { orderId: order.id, ...update.checks, guarantor },
      update: { ...update.checks, guarantor },
    });
    await logActivity(
      tx,
      actor,
      'ORDER_UPDATED',
      'order',
      order.orderNumber,
      `Updated verification checklist of ${order.orderNumber}`,
    );
  });
  return get(orderNumber);
}

/** Logs a verification call. A "verified" call ticks "phone verified"; the first call starts verification. */
export async function addCall(actor: Express.AuthUser, orderNumber: string, input: CallLogInput): Promise<AdminOrder> {
  await transaction(async (tx) => {
    const order = await findOrder(tx, orderNumber);
    assertOpenForVerification(order);
    await tx.callLog.create({
      data: {
        orderId: order.id,
        officerId: actor.id,
        officerName: actor.name,
        outcome: input.outcome,
        notes: input.notes,
      },
    });
    if (input.outcome === 'VERIFIED') {
      await tx.verificationChecklist.upsert({
        where: { orderId: order.id },
        create: { orderId: order.id, phoneVerified: true },
        update: { phoneVerified: true },
      });
    }
    if (!order.assignedToId) {
      await tx.order.update({ where: { id: order.id }, data: { assignedToId: actor.id } });
    }
    await logActivity(
      tx,
      actor,
      'ORDER_UPDATED',
      'order',
      order.orderNumber,
      `Logged a verification call on ${order.orderNumber}`,
    );
    if (order.status === 'PLACED') {
      await applyStatus(
        tx,
        await findOrder(tx, orderNumber),
        { status: 'VERIFICATION_PENDING', note: 'Verification call made.' },
        actor,
      );
    }
  });
  return get(orderNumber);
}

const CHECK_FOR_DOCUMENT = { CNIC_FRONT: 'cnicFront', CNIC_BACK: 'cnicBack', INCOME_PROOF: 'incomeProof' } as const;

export async function addDocument(
  actor: Express.AuthUser,
  orderNumber: string,
  input: OrderDocumentInput,
): Promise<AdminOrder> {
  await transaction(async (tx) => {
    const order = await findOrder(tx, orderNumber);
    await tx.document.create({
      data: {
        orderId: order.id,
        kind: input.kind,
        name: input.name,
        url: input.url,
        uploadedById: actor.id,
        uploadedBy: actor.name,
      },
    });
    const check = CHECK_FOR_DOCUMENT[input.kind as keyof typeof CHECK_FOR_DOCUMENT];
    if (check) {
      await tx.verificationChecklist.upsert({
        where: { orderId: order.id },
        create: { orderId: order.id, [check]: true },
        update: { [check]: true },
      });
    }
    await logActivity(
      tx,
      actor,
      'ORDER_UPDATED',
      'order',
      order.orderNumber,
      `Uploaded ${input.name} to ${order.orderNumber}`,
    );
  });
  return get(orderNumber);
}

/** Soft delete: the document disappears from the order but stays in the database for audit. */
export async function removeDocument(
  actor: Express.AuthUser,
  orderNumber: string,
  documentId: string,
): Promise<AdminOrder> {
  await transaction(async (tx) => {
    const order = await findOrder(tx, orderNumber);
    const { count } = await tx.document.updateMany({
      where: { id: documentId, orderId: order.id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (count === 0) fail(404, 'Document not found');
    await logActivity(
      tx,
      actor,
      'ORDER_UPDATED',
      'order',
      order.orderNumber,
      `Removed a document from ${order.orderNumber}`,
    );
  });
  return get(orderNumber);
}

export async function addNote(actor: Express.AuthUser, orderNumber: string, text: string): Promise<AdminOrder> {
  await transaction(async (tx) => {
    const order = await findOrder(tx, orderNumber);
    await tx.orderNote.create({ data: { orderId: order.id, authorId: actor.id, authorName: actor.name, text } });
    await logActivity(tx, actor, 'ORDER_UPDATED', 'order', order.orderNumber, `Added a note to ${order.orderNumber}`);
  });
  return get(orderNumber);
}
