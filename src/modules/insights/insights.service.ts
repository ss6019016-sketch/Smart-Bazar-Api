import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  type DashboardData,
  type DashboardWidgetOrder,
  type DateRange,
  type Kpi,
  type Report,
  type ReportType,
  type SearchHit,
} from '../../contracts/index.js';
import { remainingOf, roleCan } from '../../domain/rules.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../prisma/client.js';
import { daysBetween, endOfDayExclusive, fromDbDate, startOfDay, todayKey, toDbDate } from '../../utils/dates.js';
import { formatRs, normaliseCnic } from '../../utils/text.js';
import { latest as latestActivity } from '../activity/activity.service.js';
import { adminCategories } from '../categories/category.mapper.js';
import { ensureInstallmentStatuses } from '../finance/installment-status.js';
import { getSettings } from '../settings/settings.service.js';
import { bucketsFor, groupChart, percentChange, previousRange, sum } from './buckets.js';

const CLOSED: readonly string[] = ['REJECTED', 'CANCELLED'];
const FUNNEL = ['PLACED', 'VERIFICATION_PENDING', 'VERIFIED', 'APPROVED', 'DISPATCHED', 'DELIVERED'] as const;

const momentRange = (r: DateRange) => ({ gte: startOfDay(r.from), lt: endOfDayExclusive(r.to) });
const dayRange = (r: DateRange) => ({ gte: toDbDate(r.from), lte: toDbDate(r.to) });

const reportOrderInclude = {
  items: { orderBy: { position: 'asc' } },
  history: { orderBy: { at: 'asc' } },
} satisfies Prisma.OrderInclude;

type ReportOrder = Prisma.OrderGetPayload<{ include: typeof reportOrderInclude }>;

const placedIn = (r: DateRange) =>
  prisma.order.findMany({ where: { createdAt: momentRange(r) }, include: reportOrderInclude });

function toWidget(order: ReportOrder): DashboardWidgetOrder {
  return {
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    phone: order.customerPhone,
    city: order.customerCity,
    total: order.total,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    productName: order.items.map((l) => l.name).join(', '),
  };
}

/** Orders that reached one of the statuses within the period (any creation date). */
async function reachedIn(r: DateRange, statuses: readonly string[]): Promise<number> {
  const rows = await prisma.orderStatusHistory.groupBy({
    by: ['orderId'],
    where: { status: { in: statuses as never[] }, at: momentRange(r) },
  });
  return rows.length;
}

async function advanceIn(r: DateRange): Promise<number> {
  const result = await prisma.payment.aggregate({
    where: { kind: 'ADVANCE', date: dayRange(r) },
    _sum: { amount: true },
  });
  return result._sum.amount ?? 0;
}

async function activeCustomers(r: DateRange): Promise<number> {
  return (await prisma.order.groupBy({ by: ['customerId'], where: { createdAt: momentRange(r) } })).length;
}

const installmentMoney = (i: { amount: number; lateFee: number; paidAmount: number; dueDate: Date }) => ({
  amount: i.amount,
  lateFee: i.lateFee,
  paidAmount: i.paidAmount,
  dueDate: fromDbDate(i.dueDate),
});

// ================================================================ dashboard

export async function dashboard(range: DateRange): Promise<DashboardData> {
  await ensureInstallmentStatuses();
  const previous = previousRange(range);
  const today = todayKey();
  const [current, previousCount, settings, categories] = await Promise.all([
    placedIn(range),
    prisma.order.count({ where: { createdAt: momentRange(previous) } }),
    getSettings(),
    adminCategories(prisma),
  ]);
  const [pending, dueToday, overdue, lowStock, deliveredEvents, recent, waiting, overdueList, activity] =
    await Promise.all([
      prisma.order.count({ where: { status: { in: ['PLACED', 'VERIFICATION_PENDING', 'VERIFIED'] } } }),
      prisma.installment.findMany({ where: { dueDate: toDbDate(today), status: { not: 'PAID' } } }),
      prisma.installment.findMany({ where: { status: 'OVERDUE' } }),
      prisma.product.findMany({
        where: { deletedAt: null, stockStatus: { not: 'in_stock' } },
        orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
      }),
      prisma.orderStatusHistory.findMany({
        where: { status: 'DELIVERED', at: momentRange(range) },
        select: { at: true },
      }),
      prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: reportOrderInclude }),
      prisma.order.findMany({
        where: { status: { in: ['PLACED', 'VERIFICATION_PENDING'] } },
        orderBy: { createdAt: 'asc' },
        take: 6,
        include: reportOrderInclude,
      }),
      prisma.installment.findMany({
        where: { status: 'OVERDUE' },
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        take: 6,
        include: { order: { select: { orderNumber: true } }, customer: { select: { fullName: true, phone: true } } },
      }),
      latestActivity(10),
    ]);

  const kpi = (
    key: string,
    label: string,
    value: number,
    prev: number | null,
    format: Kpi['format'],
    goodWhenUp: boolean,
    hint: string,
    link: string,
  ): Kpi => ({
    key,
    label,
    value,
    format,
    trend: prev === null ? null : percentChange(value, prev),
    goodWhenUp,
    hint,
    link,
  });

  const [approved, approvedPrev, dispatched, dispatchedPrev, delivered, deliveredPrev, closed, closedPrev] =
    await Promise.all([
      reachedIn(range, ['APPROVED']),
      reachedIn(previous, ['APPROVED']),
      reachedIn(range, ['DISPATCHED']),
      reachedIn(previous, ['DISPATCHED']),
      reachedIn(range, ['DELIVERED']),
      reachedIn(previous, ['DELIVERED']),
      reachedIn(range, CLOSED),
      reachedIn(previous, CLOSED),
    ]);
  const [advance, advancePrev, customers, customersPrev] = await Promise.all([
    advanceIn(range),
    advanceIn(previous),
    activeCustomers(range),
    activeCustomers(previous),
  ]);
  const remaining = (list: typeof overdue) => sum(list, (i) => remainingOf(installmentMoney(i)));

  const kpis: Kpi[] = [
    kpi(
      'orders',
      'New orders',
      current.length,
      previousCount,
      'number',
      true,
      'Placed in this period',
      '/admin/orders',
    ),
    kpi(
      'pending',
      'Pending verification',
      pending,
      null,
      'number',
      false,
      'Waiting for a call or approval now',
      '/admin/orders?status=VERIFICATION_PENDING',
    ),
    kpi(
      'approved',
      'Approved',
      approved,
      approvedPrev,
      'number',
      true,
      'Approved in this period',
      '/admin/orders?status=APPROVED',
    ),
    kpi(
      'dispatched',
      'Dispatched',
      dispatched,
      dispatchedPrev,
      'number',
      true,
      'Sent out in this period',
      '/admin/orders?status=DISPATCHED',
    ),
    kpi(
      'delivered',
      'Delivered',
      delivered,
      deliveredPrev,
      'number',
      true,
      'Delivered in this period',
      '/admin/orders?status=DELIVERED',
    ),
    kpi(
      'closed',
      'Rejected / cancelled',
      closed,
      closedPrev,
      'number',
      false,
      'Closed without a sale',
      '/admin/orders?status=REJECTED',
    ),
    kpi(
      'revenue',
      'Advance collected',
      advance,
      advancePrev,
      'money',
      true,
      'Advance + delivery paid on delivery',
      '/admin/finance',
    ),
    kpi(
      'due-today',
      'Installments due today',
      remaining(dueToday),
      null,
      'money',
      true,
      `${dueToday.length} installments`,
      '/admin/installments?view=DUE_TODAY',
    ),
    kpi(
      'overdue',
      'Overdue amount',
      remaining(overdue),
      null,
      'money',
      false,
      `${overdue.length} installments late`,
      '/admin/recovery',
    ),
    kpi(
      'customers',
      'Active customers',
      customers,
      customersPrev,
      'number',
      true,
      'Customers who ordered in this period',
      '/admin/customers',
    ),
    kpi(
      'low-stock',
      'Low stock items',
      lowStock.length,
      null,
      'number',
      false,
      `${lowStock.filter((p) => p.stockStatus === 'out_of_stock').length} out of stock`,
      '/admin/inventory',
    ),
  ];

  const live = current.filter((o) => !CLOSED.includes(o.status));
  const buckets = bucketsFor(range);
  const categoryName = (slug: string): string => categories.find((c) => c.slug === slug)?.shortName ?? slug;
  return {
    range,
    kpis,
    ordersOverTime: {
      labels: buckets.labels,
      series: [
        { label: 'Orders', data: buckets.count(current.map((o) => o.createdAt.toISOString())) },
        { label: 'Delivered', data: buckets.count(deliveredEvents.map((e) => e.at.toISOString())) },
      ],
    },
    revenueByCategory: groupChart(
      live.flatMap((o) => o.items.map((l) => ({ key: categoryName(l.categorySlug), value: l.total * l.quantity }))),
      'Sales value (Rs)',
    ),
    statusFunnel: {
      labels: FUNNEL.map((s) => ORDER_STATUS_LABELS[s]),
      series: [
        {
          label: 'Orders',
          data: FUNNEL.map((s) => current.filter((o) => o.history.some((e) => e.status === s)).length),
        },
      ],
    },
    topProducts: groupChart(
      live.flatMap((o) => o.items.map((l) => ({ key: l.name, value: l.quantity }))),
      'Units',
      5,
    ),
    tenureDistribution: {
      labels: settings.defaultTenures.map((t) => `${t} months`),
      series: [
        {
          label: 'Orders',
          data: settings.defaultTenures.map(
            (t) => live.filter((o) => o.items.some((l) => l.tenureMonths === t)).length,
          ),
        },
      ],
    },
    cityOrders: groupChart(
      current.map((o) => ({ key: o.customerCity, value: 1 })),
      'Orders',
      8,
    ),
    recentOrders: recent.map(toWidget),
    needsVerification: waiting.map(toWidget),
    overdue: overdueList.map((i) => ({
      installmentId: i.id,
      orderNumber: i.order.orderNumber,
      customerName: i.customer.fullName,
      phone: i.customer.phone,
      amount: remainingOf(installmentMoney(i)),
      daysLate: daysBetween(fromDbDate(i.dueDate), today),
    })),
    lowStock: lowStock.slice(0, 8).map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      stockQuantity: p.stockQuantity,
      lowStockThreshold: p.lowStockThreshold,
      stockStatus: p.stockStatus,
    })),
    activity,
  };
}

// ================================================================ reports

export async function report(type: ReportType, range: DateRange): Promise<Report> {
  await ensureInstallmentStatuses();
  const today = todayKey();
  const placed = await placedIn(range);
  const live = placed.filter((o) => !CLOSED.includes(o.status));
  const payments = await prisma.payment.findMany({ where: { date: dayRange(range) } });
  const buckets = bucketsFor(range);
  const base = { type, range };

  switch (type) {
    case 'sales': {
      const rows = buckets.keys.map((key, index) => {
        const inBucket = live.filter((o) => buckets.keyOf(o.createdAt.toISOString()) === key);
        return {
          period: buckets.labels[index] ?? key,
          orders: inBucket.length,
          units: sum(inBucket, (o) => sum(o.items, (l) => l.quantity)),
          sales: sum(inBucket, (o) => o.total),
          advance: sum(inBucket, (o) => o.advance),
        };
      });
      const value = sum(live, (o) => o.total);
      return {
        ...base,
        title: 'Sales report',
        summary: [
          { label: 'Orders (excl. rejected / cancelled)', value: live.length, format: 'number' },
          { label: 'Sales value (total payable)', value, format: 'money' },
          { label: 'Average order value', value: live.length ? Math.round(value / live.length) : 0, format: 'money' },
          { label: 'Advance agreed', value: sum(live, (o) => o.advance), format: 'money' },
        ],
        chart: {
          kind: 'line',
          money: true,
          labels: buckets.labels,
          series: [{ label: 'Sales value (Rs)', data: rows.map((r) => r.sales) }],
        },
        columns: [
          { key: 'period', label: 'Period', format: 'text' },
          { key: 'orders', label: 'Orders', format: 'number' },
          { key: 'units', label: 'Units', format: 'number' },
          { key: 'sales', label: 'Sales value', format: 'money' },
          { key: 'advance', label: 'Advance', format: 'money' },
        ],
        rows,
      };
    }
    case 'order-status': {
      const rows = ORDER_STATUSES.map((status) => {
        const list = placed.filter((o) => o.status === status);
        return {
          status: ORDER_STATUS_LABELS[status],
          orders: list.length,
          share: placed.length ? Math.round((list.length / placed.length) * 1000) / 10 : 0,
          value: sum(list, (o) => o.total),
        };
      }).filter((r) => r.orders > 0);
      return {
        ...base,
        title: 'Orders by status',
        summary: [
          { label: 'Orders placed', value: placed.length, format: 'number' },
          { label: 'Delivered', value: placed.filter((o) => o.status === 'DELIVERED').length, format: 'number' },
          {
            label: 'Rejection rate',
            value: placed.length
              ? Math.round((placed.filter((o) => o.status === 'REJECTED').length / placed.length) * 1000) / 10
              : 0,
            format: 'percent',
          },
        ],
        chart: {
          kind: 'hbar',
          money: false,
          labels: rows.map((r) => r.status),
          series: [{ label: 'Orders', data: rows.map((r) => r.orders) }],
        },
        columns: [
          { key: 'status', label: 'Status', format: 'text' },
          { key: 'orders', label: 'Orders', format: 'number' },
          { key: 'share', label: 'Share', format: 'percent' },
          { key: 'value', label: 'Value', format: 'money' },
        ],
        rows,
      };
    }
    case 'collections': {
      const rows = buckets.keys.map((key, index) => {
        const inBucket = payments.filter((p) => buckets.keyOf(fromDbDate(p.date)) === key);
        const installments = inBucket.filter((p) => p.kind === 'INSTALLMENT');
        return {
          period: buckets.labels[index] ?? key,
          payments: inBucket.length,
          installments: sum(installments, (p) => p.amount - p.lateFee),
          advance: sum(
            inBucket.filter((p) => p.kind === 'ADVANCE'),
            (p) => p.amount,
          ),
          lateFees: sum(inBucket, (p) => p.lateFee),
          total: sum(inBucket, (p) => p.amount),
        };
      });
      return {
        ...base,
        title: 'Installment collection',
        summary: [
          { label: 'Collected', value: sum(payments, (p) => p.amount), format: 'money' },
          { label: 'Payments', value: payments.length, format: 'number' },
          { label: 'Late fees', value: sum(payments, (p) => p.lateFee), format: 'money' },
        ],
        chart: {
          kind: 'bar',
          money: true,
          labels: buckets.labels,
          series: [
            { label: 'Installments', data: rows.map((r) => r.installments) },
            { label: 'Advance', data: rows.map((r) => r.advance) },
          ],
        },
        columns: [
          { key: 'period', label: 'Period', format: 'text' },
          { key: 'payments', label: 'Payments', format: 'number' },
          { key: 'installments', label: 'Installments', format: 'money' },
          { key: 'advance', label: 'Advance', format: 'money' },
          { key: 'lateFees', label: 'Late fees', format: 'money' },
          { key: 'total', label: 'Total', format: 'money' },
        ],
        rows,
      };
    }
    case 'recovery': {
      const [overdueRows, due, staff] = await Promise.all([
        prisma.installment.findMany({
          where: { status: 'OVERDUE' },
          orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
          include: {
            order: { select: { orderNumber: true, customerCity: true } },
            customer: { select: { fullName: true, phone: true } },
          },
        }),
        prisma.installment.findMany({ where: { dueDate: dayRange(range) }, select: { status: true } }),
        prisma.user.findMany({ select: { id: true, name: true } }),
      ]);
      const overdue = overdueRows.map((i) => ({
        ...i,
        daysLate: daysBetween(fromDbDate(i.dueDate), today),
        remaining: remainingOf(installmentMoney(i)),
      }));
      const aging = [
        ['1–30 days', 1, 30],
        ['31–60 days', 31, 60],
        ['61–90 days', 61, 90],
        ['90+ days', 91, Infinity],
      ] as const;
      return {
        ...base,
        title: 'Overdue & recovery',
        summary: [
          { label: 'Overdue now', value: sum(overdue, (i) => i.remaining), format: 'money' },
          { label: 'Overdue installments', value: overdue.length, format: 'number' },
          {
            label: 'Paid of due in period',
            value: due.length
              ? Math.round((due.filter((i) => i.status === 'PAID').length / due.length) * 1000) / 10
              : 0,
            format: 'percent',
          },
        ],
        chart: {
          kind: 'bar',
          money: true,
          labels: aging.map((a) => a[0]),
          series: [
            {
              label: 'Overdue (Rs)',
              data: aging.map(([, min, max]) =>
                sum(
                  overdue.filter((i) => i.daysLate >= min && i.daysLate <= max),
                  (i) => i.remaining,
                ),
              ),
            },
          ],
        },
        columns: [
          { key: 'orderNumber', label: 'Order', format: 'text' },
          { key: 'customer', label: 'Customer', format: 'text' },
          { key: 'phone', label: 'Phone', format: 'text' },
          { key: 'city', label: 'City', format: 'text' },
          { key: 'dueDate', label: 'Due date', format: 'date' },
          { key: 'daysLate', label: 'Days late', format: 'number' },
          { key: 'amount', label: 'Amount due', format: 'money' },
          { key: 'officer', label: 'Officer', format: 'text' },
          { key: 'promise', label: 'Promise to pay', format: 'date' },
        ],
        rows: overdue.map((i) => ({
          orderNumber: i.order.orderNumber,
          customer: i.customer.fullName,
          phone: i.customer.phone,
          city: i.order.customerCity,
          dueDate: fromDbDate(i.dueDate),
          daysLate: i.daysLate,
          amount: i.remaining,
          officer: staff.find((s) => s.id === i.assignedToId)?.name ?? '',
          promise: i.promiseToPay ? fromDbDate(i.promiseToPay) : '',
        })),
      };
    }
    case 'products': {
      const products = await prisma.product.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true, sku: true, stockQuantity: true, category: { select: { slug: true } } },
      });
      const rows = products
        .map((p) => {
          const lines = live.flatMap((o) => o.items.filter((l) => l.productId === p.id));
          return {
            product: p.name,
            sku: p.sku,
            category: p.category.slug,
            units: sum(lines, (l) => l.quantity),
            sales: sum(lines, (l) => l.total * l.quantity),
            stock: p.stockQuantity,
          };
        })
        .sort((a, b) => b.units - a.units || b.sales - a.sales);
      return {
        ...base,
        title: 'Product performance',
        summary: [
          { label: 'Products sold', value: rows.filter((r) => r.units > 0).length, format: 'number' },
          { label: 'Units', value: sum(rows, (r) => r.units), format: 'number' },
          { label: 'Sales value', value: sum(rows, (r) => r.sales), format: 'money' },
        ],
        chart: {
          kind: 'hbar',
          money: false,
          labels: rows.slice(0, 10).map((r) => r.product),
          series: [{ label: 'Units', data: rows.slice(0, 10).map((r) => r.units) }],
        },
        columns: [
          { key: 'product', label: 'Product', format: 'text' },
          { key: 'sku', label: 'SKU', format: 'text' },
          { key: 'category', label: 'Category', format: 'text' },
          { key: 'units', label: 'Units', format: 'number' },
          { key: 'sales', label: 'Sales value', format: 'money' },
          { key: 'stock', label: 'In stock', format: 'number' },
        ],
        rows,
      };
    }
    case 'cities': {
      const overdue = await prisma.installment.findMany({
        where: { status: 'OVERDUE' },
        include: { order: { select: { customerCity: true } } },
      });
      const cities = [...new Set(placed.map((o) => o.customerCity))];
      const rows = cities
        .map((city) => {
          const list = placed.filter((o) => o.customerCity === city);
          return {
            city,
            orders: list.length,
            delivered: list.filter((o) => o.status === 'DELIVERED').length,
            sales: sum(
              list.filter((o) => !CLOSED.includes(o.status)),
              (o) => o.total,
            ),
            overdue: sum(
              overdue.filter((i) => i.order.customerCity === city),
              (i) => remainingOf(installmentMoney(i)),
            ),
          };
        })
        .sort((a, b) => b.orders - a.orders);
      return {
        ...base,
        title: 'City report',
        summary: [
          { label: 'Cities', value: rows.length, format: 'number' },
          { label: 'Orders', value: placed.length, format: 'number' },
        ],
        chart: {
          kind: 'bar',
          money: false,
          labels: rows.map((r) => r.city),
          series: [{ label: 'Orders', data: rows.map((r) => r.orders) }],
        },
        columns: [
          { key: 'city', label: 'City', format: 'text' },
          { key: 'orders', label: 'Orders', format: 'number' },
          { key: 'delivered', label: 'Delivered', format: 'number' },
          { key: 'sales', label: 'Sales value', format: 'money' },
          { key: 'overdue', label: 'Overdue now', format: 'money' },
        ],
        rows,
      };
    }
    case 'officers': {
      const [staff, events] = await Promise.all([
        prisma.user.findMany({ select: { id: true, name: true, role: true } }),
        prisma.orderStatusHistory.findMany({
          where: { at: momentRange(range) },
          select: { status: true, byName: true, byId: true },
        }),
      ]);
      const rows = staff
        .map((s) => {
          const own = events.filter((e) => (e.byId ? e.byId === s.id : e.byName === s.name));
          const collected = payments.filter(
            (p) => (p.recordedById ? p.recordedById === s.id : p.recordedByName === s.name) && p.kind === 'INSTALLMENT',
          );
          return {
            officer: s.name,
            role: s.role.replace(/_/g, ' ').toLowerCase(),
            actions: own.length,
            approved: own.filter((e) => e.status === 'APPROVED').length,
            rejected: own.filter((e) => e.status === 'REJECTED').length,
            delivered: own.filter((e) => e.status === 'DELIVERED').length,
            payments: collected.length,
            collected: sum(collected, (p) => p.amount),
          };
        })
        .sort((a, b) => b.actions + b.payments - (a.actions + a.payments));
      return {
        ...base,
        title: 'Officer performance',
        summary: [
          { label: 'Status changes', value: events.length, format: 'number' },
          { label: 'Installments collected', value: sum(rows, (r) => r.collected), format: 'money' },
        ],
        chart: {
          kind: 'bar',
          money: false,
          labels: rows.map((r) => r.officer),
          series: [
            { label: 'Approved', data: rows.map((r) => r.approved) },
            { label: 'Payments recorded', data: rows.map((r) => r.payments) },
          ],
        },
        columns: [
          { key: 'officer', label: 'Officer', format: 'text' },
          { key: 'role', label: 'Role', format: 'text' },
          { key: 'actions', label: 'Status changes', format: 'number' },
          { key: 'approved', label: 'Approved', format: 'number' },
          { key: 'rejected', label: 'Rejected', format: 'number' },
          { key: 'delivered', label: 'Delivered', format: 'number' },
          { key: 'payments', label: 'Payments', format: 'number' },
          { key: 'collected', label: 'Collected', format: 'money' },
        ],
        rows,
      };
    }
  }
}

// ================================================================ global search

/** Ctrl+K search: orders, customers and products the signed-in role may see (5 of each). */
export async function search(user: Express.AuthUser, term: string): Promise<SearchHit[]> {
  const words = term.trim().split(/\s+/).filter(Boolean);
  if (term.trim().length < 2) return [];
  const hits: SearchHit[] = [];
  if (roleCan(user.role, 'orders.view')) {
    const orders = await prisma.order.findMany({
      where: {
        AND: words.map((word) => ({
          OR: [
            { orderNumber: { contains: word, mode: 'insensitive' } },
            { customerName: { contains: word, mode: 'insensitive' } },
            { customerPhone: { contains: word } },
            { customerCnic: { contains: /^\d{13}$/.test(word) ? normaliseCnic(word) : word } },
          ],
        })),
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    hits.push(
      ...orders.map((o) => ({
        kind: 'order' as const,
        title: o.orderNumber,
        subtitle: `${o.customerName} · ${ORDER_STATUS_LABELS[o.status]} · ${formatRs(o.total)}`,
        link: `/admin/orders/${o.orderNumber}`,
      })),
    );
  }
  if (roleCan(user.role, 'customers.view')) {
    const customers = await prisma.customer.findMany({
      where: {
        deletedAt: null,
        AND: words.map((word) => ({
          OR: [
            { fullName: { contains: word, mode: 'insensitive' } },
            { phone: { contains: word } },
            { cnic: { contains: /^\d{13}$/.test(word) ? normaliseCnic(word) : word } },
          ],
        })),
      },
      take: 5,
    });
    hits.push(
      ...customers.map((c) => ({
        kind: 'customer' as const,
        title: c.fullName,
        subtitle: `${c.phone} · ${c.city}`,
        link: `/admin/customers/${c.id}`,
      })),
    );
  }
  if (roleCan(user.role, 'products.view')) {
    const products = await prisma.product.findMany({
      where: {
        deletedAt: null,
        AND: words.map((word) => ({
          OR: [
            { name: { contains: word, mode: 'insensitive' } },
            { sku: { contains: word, mode: 'insensitive' } },
            { brand: { name: { contains: word, mode: 'insensitive' } } },
          ],
        })),
      },
      take: 5,
    });
    hits.push(
      ...products.map((p) => ({
        kind: 'product' as const,
        title: p.name,
        subtitle: `${p.sku} · ${formatRs(p.price)} · ${p.stockQuantity} in stock`,
        link: `/admin/products/${p.id}/edit`,
      })),
    );
  }
  return hits;
}
