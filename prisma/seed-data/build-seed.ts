import { DEFAULT_SETTINGS } from '../../src/domain/default-settings.js';
import { MOCK_BANNERS } from './banners.data.js';
import { MOCK_CATEGORIES } from './categories.data.js';
import { SEED_ABOUT, SEED_FAQS, SEED_INFO_PAGES } from './content.data.js';
import { MOCK_PRODUCTS } from './products/index.js';
import {
  type ActivityEntry,
  type AdminNotification,
  type AdminOrder,
  type AdminProduct,
  type CallLog,
  type Customer,
  type OrderLine,
  type OrderStatus,
  type OrderStatusEvent,
  type Payment,
  type PaymentMethod,
  type Role,
  type StockMovement,
  type VerificationRecord,
  emptyVerification,
  stockStatusFor,
} from '../../src/contracts/index.js';
import { addDays, dateKeyOf, toDateKey } from '../../src/utils/dates.js';
import { customizePlan } from '../../src/utils/installment.js';
import { createOrderNumber, seededRandom } from '../../src/utils/ids.js';
import { slugify } from '../../src/utils/text.js';
import { DEMO_USERS, type DbSchema, type StoredInstallment, type StoredStaff } from './seed-types.js';
import { STATUS_NOTES, buildSchedule, deliveryChargeFor, remainingOf } from './seed-rules.js';

const FIRST_NAMES = [
  'Ahmed',
  'Ali',
  'Bilal',
  'Danish',
  'Faisal',
  'Hamza',
  'Imran',
  'Junaid',
  'Kashif',
  'Nadeem',
  'Omar',
  'Rizwan',
  'Saad',
  'Tariq',
  'Waqas',
  'Zubair',
  'Ayesha',
  'Fatima',
  'Hira',
  'Iqra',
  'Maryam',
  'Nida',
  'Rabia',
  'Saima',
  'Sadia',
  'Zainab',
  'Asad',
  'Shahid',
  'Naveed',
  'Farhan',
];
const LAST_NAMES = [
  'Khan',
  'Ahmed',
  'Malik',
  'Butt',
  'Qureshi',
  'Siddiqui',
  'Chaudhry',
  'Sheikh',
  'Raza',
  'Hussain',
  'Iqbal',
  'Akhtar',
  'Javed',
  'Mirza',
  'Abbasi',
  'Baloch',
  'Shah',
  'Rana',
  'Awan',
  'Memon',
];
const CITY_AREAS: Record<string, { areas: string[]; cnicPrefix: string; weight: number }> = {
  Karachi: { areas: ['Gulshan-e-Iqbal', 'North Nazimabad', 'Korangi', 'Malir Cantt'], cnicPrefix: '42101', weight: 9 },
  Lahore: { areas: ['Johar Town', 'Model Town', 'Gulberg III', 'Samanabad'], cnicPrefix: '35202', weight: 8 },
  Islamabad: { areas: ['G-9/3', 'F-10/2', 'I-8/4'], cnicPrefix: '61101', weight: 3 },
  Rawalpindi: { areas: ['Satellite Town', 'Saddar', 'Chaklala Scheme III'], cnicPrefix: '37405', weight: 3 },
  Faisalabad: { areas: ['Madina Town', 'Peoples Colony'], cnicPrefix: '33100', weight: 3 },
  Multan: { areas: ['Gulgasht Colony', 'Shah Rukn-e-Alam'], cnicPrefix: '36302', weight: 2 },
  Hyderabad: { areas: ['Latifabad Unit 7', 'Qasimabad'], cnicPrefix: '41303', weight: 2 },
  Peshawar: { areas: ['Hayatabad Phase 3', 'University Town'], cnicPrefix: '17301', weight: 2 },
  Quetta: { areas: ['Jinnah Town', 'Samungli Road'], cnicPrefix: '54400', weight: 1 },
  Sialkot: { areas: ['Cantt', 'Paris Road'], cnicPrefix: '34603', weight: 1 },
  Gujranwala: { areas: ['Satellite Town', 'Model Town'], cnicPrefix: '34101', weight: 1 },
  Sukkur: { areas: ['Military Road', 'Barrage Colony'], cnicPrefix: '45504', weight: 1 },
};
const REJECT_REASONS = [
  'CNIC details did not match the customer.',
  'Customer could not provide a reference.',
  'Address could not be verified.',
];
const CANCEL_REASONS = [
  'Customer changed their mind.',
  'Customer found the monthly amount too high.',
  'Duplicate order.',
];
const RETURN_REASONS = ['Product arrived damaged; replaced under warranty.', 'Customer returned within 7 days.'];
const REFERENCE_RELATIONS = ['Brother', 'Cousin', 'Colleague', 'Uncle', 'Neighbour'];

const HOUR = 3_600_000;

/** Builds the complete demo database relative to `now`, deterministically. */
export function buildSeed(now: Date): DbSchema {
  const rnd = seededRandom(20261215);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const between = (min: number, max: number): number => min + Math.floor(rnd() * (max - min + 1));
  const digits = (count: number): string => Array.from({ length: count }, () => between(0, 9)).join('');
  const today = toDateKey(now);
  const settings = structuredClone(DEFAULT_SETTINGS);

  // ------------------------------------------------------------ staff
  const staff: StoredStaff[] = DEMO_USERS.map((user, index) => ({
    id: `stf-${index + 1}`,
    name: user.name,
    email: user.email,
    phone: `0300${String(1234501 + index)}`,
    role: user.role as Role,
    isActive: true,
    avatar: '',
    lastLoginAt: new Date(now.getTime() - (index + 1) * 5 * HOUR).toISOString(),
    createdAt: addDays(now, -300).toISOString(),
    password: user.password,
  }));
  staff.push(
    seedStaff('stf-6', 'Ayesha Noor', 'ayesha@smartbazar.pk', 'VERIFICATION_OFFICER', now),
    seedStaff('stf-7', 'Kamran Shah', 'kamran@smartbazar.pk', 'RECOVERY_OFFICER', now),
  );
  const byRole = (role: Role): StoredStaff[] => staff.filter((s) => s.role === role);
  const verifiers = byRole('VERIFICATION_OFFICER');
  const recoveryOfficers = byRole('RECOVERY_OFFICER');
  const salesStaff = byRole('SALES_STAFF')[0];
  const manager = byRole('MANAGER')[0];

  // ------------------------------------------------------------ catalogue
  const products: AdminProduct[] = MOCK_PRODUCTS.map((product, index) => ({
    ...structuredClone(product),
    sku: `${product.id.split('-')[0].toUpperCase()}-${product.id.split('-')[1]}`,
    stockQuantity: 0,
    reservedQuantity: 0,
    lowStockThreshold: 5,
    isActive: true,
    seo: { title: `${product.name} on Installments`, description: product.shortDescription },
    updatedAt: addDays(now, -(index % 20)).toISOString(),
  }));
  const categories = MOCK_CATEGORIES.map((category) => ({
    ...structuredClone(category),
    parentId: null,
    showOnHome: true,
    isActive: true,
  }));
  const brands = [...new Set(products.map((p) => p.brand))].sort().map((name, index) => ({
    id: `brd-${index + 1}`,
    name,
    slug: slugify(name),
    logo: '',
    isActive: true,
    productCount: 0,
  }));
  const banners = MOCK_BANNERS.map((banner, index) => ({
    ...structuredClone(banner),
    isActive: true,
    sortOrder: index + 1,
    startsAt: null,
    endsAt: null,
  }));
  const saleEnd = addDays(now, 9);
  saleEnd.setHours(23, 59, 59, 0);
  const campaigns = [
    {
      id: 'cmp-1',
      title: '12.12 YEAR END DEALS',
      subtitle: 'Limited stock at special installment prices. Grab yours before the timer runs out.',
      startsAt: addDays(now, -5).toISOString(),
      endsAt: saleEnd.toISOString(),
      link: { commands: ['/shop'], queryParams: { tag: 'mega-deal' } },
      discountPercent: 15,
      productIds: products.filter((p) => p.tags.includes('mega-deal')).map((p) => p.id),
      bannerImage: '',
      badgeImage: '',
      isActive: true,
    },
  ];

  // ------------------------------------------------------------ customers and orders
  const customers: Customer[] = [];
  const orders: AdminOrder[] = [];
  const installments: StoredInstallment[] = [];
  const payments: Payment[] = [];
  const usedNumbers = new Set<string>();
  const cityPool = Object.entries(CITY_AREAS).flatMap(([city, info]) => Array<string>(info.weight).fill(city));
  const orderable = products.filter((p) => p.stockStatus !== 'out_of_stock');
  let receiptCounter = 1000;

  const newCustomer = (createdAt: Date): Customer => {
    const city = pick(cityPool);
    const info = CITY_AREAS[city];
    const customer: Customer = {
      id: `cus-${customers.length + 1}`,
      fullName: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
      phone: `03${pick(['00', '01', '03', '11', '12', '21', '33', '45'])}${digits(7)}`,
      cnic: rnd() < 0.85 ? `${info.cnicPrefix}-${digits(7)}-${between(1, 9)}` : '',
      city,
      address: `House ${between(1, 240)}, Street ${between(1, 30)}, ${pick(info.areas)}, ${city}`,
      tags: [],
      notes: [],
      createdAt: createdAt.toISOString(),
    };
    customers.push(customer);
    return customer;
  };

  const recordPayment = (payment: Omit<Payment, 'id' | 'receiptNo' | 'createdAt'>): void => {
    receiptCounter += 1;
    payments.push({
      ...payment,
      id: `pay-${payments.length + 1}`,
      receiptNo: `RCP-${payment.date.slice(2).replace(/-/g, '')}-${receiptCounter}`,
      createdAt: new Date(`${payment.date}T${String(between(10, 19)).padStart(2, '0')}:15:00`).toISOString(),
    });
  };

  const ORDER_COUNT = 96;
  for (let i = 0; i < ORDER_COUNT; i++) {
    // Most orders are recent; about a third are 2.5 to 8 months old (gives finance history).
    const daysAgo = i < 5 ? 0 : i < 64 ? Math.floor(75 * rnd() ** 1.5) : between(75, 240);
    const created = addDays(now, -daysAgo);
    created.setHours(between(9, 21), between(0, 59), 0, 0);
    if (created > now) {
      created.setTime(now.getTime() - between(10, 200) * 60_000);
    }

    const repeat = customers.length > 10 && rnd() < 0.15;
    const customer = repeat ? pick(customers) : newCustomer(created);
    const product = pick(orderable);
    const tenure = pick([12, 12, 12, 10, 10, 9, 11]);
    const plan = product.installmentPlans.find((p) => p.tenureMonths === tenure) ?? product.installmentPlans[0];
    const extraAdvance = rnd() < 0.2 ? between(1, 6) * 2000 : 0;
    const quantity = product.categorySlug === 'fans' && rnd() < 0.3 ? 2 : 1;
    const line: OrderLine = {
      productId: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      categorySlug: product.categorySlug,
      image: product.images[0].src,
      price: product.price,
      quantity,
      plan: customizePlan(plan, plan.advance + extraAdvance),
    };
    const source = pick(['WEBSITE', 'WEBSITE', 'WEBSITE', 'WHATSAPP', 'WHATSAPP', 'PHONE'] as const);
    const verifier = pick(verifiers);

    let orderNumber = createOrderNumber(created, rnd);
    while (usedNumbers.has(orderNumber)) {
      orderNumber = createOrderNumber(created, rnd);
    }
    usedNumbers.add(orderNumber);

    // Target status depends on the age of the order.
    const flow: OrderStatus[] = ['PLACED', 'VERIFICATION_PENDING', 'VERIFIED', 'APPROVED', 'DISPATCHED', 'DELIVERED'];
    let reach: number;
    let terminal: 'REJECTED' | 'CANCELLED' | 'RETURNED' | null = null;
    if (daysAgo === 0) {
      reach = between(0, 1);
    } else if (daysAgo === 1) {
      reach = between(1, 3);
    } else if (daysAgo <= 3) {
      reach = between(3, 4);
    } else {
      reach = 5;
      const roll = rnd();
      if (roll < 0.08) {
        terminal = 'REJECTED';
        reach = between(1, 2);
      } else if (roll < 0.13) {
        terminal = 'CANCELLED';
        reach = pick([0, 3]);
      } else if (roll < 0.16) {
        terminal = 'RETURNED';
      }
    }

    const durations = [0, between(1, 3), between(2, 5), between(1, 4), between(18, 30), between(30, 72)];
    const history: OrderStatusEvent[] = [];
    let time = created.getTime();
    for (let step = 0; step <= reach; step++) {
      time += durations[step] * HOUR;
      if (time > now.getTime()) {
        terminal = null;
        break;
      }
      const status = flow[step];
      history.push({ status, at: new Date(time).toISOString(), note: STATUS_NOTES[status], by: actorFor(status) });
    }
    if (terminal) {
      time += (terminal === 'RETURNED' ? between(48, 120) : between(1, 6)) * HOUR;
      if (time <= now.getTime()) {
        const reason = pick(
          terminal === 'REJECTED' ? REJECT_REASONS : terminal === 'CANCELLED' ? CANCEL_REASONS : RETURN_REASONS,
        );
        history.push({ status: terminal, at: new Date(time).toISOString(), note: reason, by: actorFor(terminal) });
      } else {
        terminal = null;
      }
    }
    const status = history[history.length - 1].status;
    const reached = (s: OrderStatus): OrderStatusEvent | undefined => history.find((event) => event.status === s);

    const deliveryCharge = deliveryChargeFor(customer.city, settings.deliveryCities);
    const order: AdminOrder = {
      id: `ord-${i + 1}`,
      orderNumber,
      status,
      source,
      customerId: customer.id,
      customer: {
        fullName: customer.fullName,
        phone: customer.phone,
        cnic: customer.cnic || undefined,
        city: customer.city,
        address: customer.address,
      },
      items: [line],
      totals: {
        advance: line.plan.advance * quantity,
        monthly: line.plan.monthly * quantity,
        total: line.plan.total * quantity,
        deliveryCharge,
      },
      history,
      createdAt: created.toISOString(),
      estimatedDelivery: toDateKey(addDays(created, 3)),
      deliveredAt: reached('DELIVERED')?.at,
      assignedTo: status === 'PLACED' && rnd() < 0.5 ? null : verifier.id,
      assignedToName: null,
      verification: verificationFor(status, history),
      notes: [],
      flags: [],
      closingReason: terminal ? history[history.length - 1].note : null,
    };
    order.assignedToName = order.assignedTo ? verifier.name : null;
    orders.push(order);

    // Schedule and payments for approved orders.
    if (reached('APPROVED') && status !== 'CANCELLED' && status !== 'RETURNED') {
      const base = order.deliveredAt ? dateKeyOf(order.deliveredAt) : order.estimatedDelivery;
      const officer = pick(recoveryOfficers);
      const schedule = buildSchedule(order, base, officer.id);
      const payerQuality = pick([0.97, 0.9, 0.85, 0.75, 0.45]);
      let missed = false;
      for (const installment of schedule) {
        if (installment.dueDate > today) {
          break;
        }
        const pays = rnd() < (missed ? payerQuality - 0.3 : payerQuality);
        if (pays) {
          const lateDays = rnd() < 0.15 ? between(4, 12) : -between(0, 4);
          const paidDate = addDays(new Date(`${installment.dueDate}T12:00:00`), lateDays);
          const paidKey = toDateKey(paidDate > now ? now : paidDate);
          const lateFee = lateDays > settings.lateFee.graceDays ? settings.lateFee.value : 0;
          installment.lateFee = lateFee;
          installment.paidAmount = installment.amount + lateFee;
          installment.paidAt = new Date(`${paidKey}T13:00:00`).toISOString();
          recordPayment({
            orderId: order.id,
            orderNumber,
            customerId: customer.id,
            customerName: customer.fullName,
            installmentId: installment.id,
            installmentNumber: installment.number,
            kind: 'INSTALLMENT',
            amount: installment.paidAmount,
            lateFee,
            method: pickMethod(rnd),
            date: paidKey,
            note: '',
            recordedByName: officer.name,
          });
        } else if (rnd() < 0.3) {
          const partial = Math.round((installment.amount * between(30, 70)) / 1000) * 10;
          installment.paidAmount = partial;
          recordPayment({
            orderId: order.id,
            orderNumber,
            customerId: customer.id,
            customerName: customer.fullName,
            installmentId: installment.id,
            installmentNumber: installment.number,
            kind: 'INSTALLMENT',
            amount: partial,
            lateFee: 0,
            method: 'CASH',
            date: installment.dueDate <= today ? installment.dueDate : today,
            note: 'Part payment',
            recordedByName: officer.name,
          });
          missed = true;
        } else {
          missed = true;
        }
        if (remainingOf(installment) > 0 && installment.dueDate < toDateKey(addDays(now, -5)) && rnd() < 0.6) {
          const promise = toDateKey(addDays(now, between(1, 7)));
          installment.promiseToPay = promise;
          installment.followUps.push({
            id: `fu-${installment.id}`,
            at: addDays(now, -between(1, 3)).toISOString(),
            byName: officer.name,
            note: pick([
              'Customer said salary is delayed.',
              'Promised to pay after Friday.',
              'Brother will pay on his behalf.',
            ]),
            promiseToPay: promise,
          });
        }
      }
      installments.push(...schedule);
    }
    if (order.deliveredAt) {
      recordPayment({
        orderId: order.id,
        orderNumber,
        customerId: customer.id,
        customerName: customer.fullName,
        installmentId: null,
        installmentNumber: null,
        kind: 'ADVANCE',
        amount: order.totals.advance + deliveryCharge,
        lateFee: 0,
        method: 'CASH',
        date: dateKeyOf(order.deliveredAt),
        note: 'Collected by rider on delivery',
        recordedByName: salesStaff.name,
      });
    }
  }

  const demo = demoOrder(products, verifiers[0], salesStaff);
  orders.push(demo);
  installments.push(...buildSchedule(demo, demo.estimatedDelivery, recoveryOfficers[0].id));
  customers.push({
    id: 'cus-demo',
    fullName: 'Demo Customer',
    phone: '03001234567',
    cnic: '42101-1234567-1',
    city: 'Karachi',
    address: 'House 1, Block 2, Gulshan-e-Iqbal',
    tags: [],
    notes: [],
    createdAt: '2026-12-10T10:15:00.000Z',
  });

  // Tags, a blacklisted customer and a likely duplicate (same CNIC, different phone).
  for (const customer of customers) {
    const own = installments.filter((ins) => ins.customerId === customer.id);
    const late = own.some((ins) => remainingOf(ins) > 0 && ins.dueDate < toDateKey(addDays(now, -15)));
    const paidCount = own.filter((ins) => remainingOf(ins) === 0).length;
    if (late) {
      customer.tags.push('RISKY');
      customer.notes.push({
        id: `note-${customer.id}`,
        at: addDays(now, -2).toISOString(),
        authorName: manager.name,
        text: 'Payments are late. Recovery team to call weekly.',
      });
    } else if (paidCount >= 2) {
      customer.tags.push('GOOD_PAYER');
    }
  }
  const rejected = orders.find((o) => o.status === 'REJECTED');
  if (rejected) {
    const blacklisted = customers.find((c) => c.id === rejected.customerId);
    if (blacklisted) {
      blacklisted.tags = ['BLACKLISTED'];
      blacklisted.notes.push({
        id: `note-bl-${blacklisted.id}`,
        at: rejected.history[rejected.history.length - 1].at,
        authorName: manager.name,
        text: 'Provided fake CNIC details. Do not approve new orders.',
      });
    }
  }
  const original = customers.find((c) => c.cnic && c.tags.length === 0);
  if (original) {
    const twin = newCustomer(addDays(now, -6));
    twin.fullName = original.fullName;
    twin.cnic = original.cnic;
    twin.city = original.city;
    twin.address = original.address;
  }

  // ------------------------------------------------------------ stock
  const sold = new Map<string, number>();
  const stockMoves: StockMovement[] = [];
  const dispatchedLines = orders
    .filter((o) => o.history.some((e) => e.status === 'DISPATCHED') && o.status !== 'RETURNED')
    .map((o) => ({ order: o, at: o.history.find((e) => e.status === 'DISPATCHED')?.at ?? o.createdAt }))
    .sort((a, b) => a.at.localeCompare(b.at));
  for (const { order } of dispatchedLines) {
    for (const item of order.items) {
      sold.set(item.productId, (sold.get(item.productId) ?? 0) + item.quantity);
    }
  }
  const balances = new Map<string, number>();
  const openingAt = addDays(now, -250).toISOString();
  for (const product of products) {
    const original = MOCK_PRODUCTS.find((p) => p.id === product.id);
    const target =
      original?.stockStatus === 'out_of_stock'
        ? 0
        : original?.stockStatus === 'low_stock'
          ? between(2, 4)
          : between(8, 40);
    const opening = target + (sold.get(product.id) ?? 0);
    product.stockQuantity = target;
    product.stockStatus = stockStatusFor(target, product.lowStockThreshold);
    balances.set(product.id, opening);
    stockMoves.push({
      id: `stk-open-${product.id}`,
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      quantity: opening,
      balanceAfter: opening,
      reason: 'OPENING',
      note: 'Opening stock',
      at: openingAt,
      byName: salesStaff.name,
    });
  }
  for (const { order, at } of dispatchedLines) {
    for (const item of order.items) {
      const balance = (balances.get(item.productId) ?? 0) - item.quantity;
      balances.set(item.productId, balance);
      stockMoves.push({
        id: `stk-${order.id}-${item.productId}`,
        productId: item.productId,
        productName: item.name,
        sku: products.find((p) => p.id === item.productId)?.sku ?? '',
        quantity: -item.quantity,
        balanceAfter: balance,
        reason: 'SALE',
        note: 'Dispatched to customer',
        orderNumber: order.orderNumber,
        at,
        byName: salesStaff.name,
      });
    }
  }
  stockMoves.sort((a, b) => b.at.localeCompare(a.at));

  // ------------------------------------------------------------ notifications and activity
  const notifications: AdminNotification[] = [];
  const notify = (n: Omit<AdminNotification, 'id'>): void => {
    notifications.push({ ...n, id: `ntf-${notifications.length + 1}` });
  };
  for (const order of orders.filter((o) => o.status === 'PLACED')) {
    notify({
      type: 'NEW_ORDER',
      title: `New order ${order.orderNumber}`,
      message: `${order.customer.fullName} (${order.customer.city}) ordered ${order.items[0].name}.`,
      link: `/admin/orders/${order.orderNumber}`,
      createdAt: order.createdAt,
      read: false,
    });
  }
  const overdue = installments.filter((ins) => remainingOf(ins) > 0 && ins.dueDate < today);
  if (overdue.length) {
    notify({
      type: 'OVERDUE',
      title: `${overdue.length} installments are overdue`,
      message: `Rs ${overdue.reduce((sum, ins) => sum + remainingOf(ins), 0).toLocaleString('en-PK')} is waiting to be recovered.`,
      link: '/admin/recovery',
      createdAt: new Date(now.getTime() - 3 * HOUR).toISOString(),
      read: false,
    });
  }
  const lowStock = products.filter((p) => p.stockStatus !== 'in_stock');
  notify({
    type: 'LOW_STOCK',
    title: `${lowStock.length} products are low or out of stock`,
    message: lowStock
      .slice(0, 3)
      .map((p) => p.name)
      .join(', '),
    link: '/admin/inventory',
    createdAt: new Date(now.getTime() - 26 * HOUR).toISOString(),
    read: true,
  });
  notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const activity: ActivityEntry[] = [];
  for (const order of orders) {
    for (const event of order.history) {
      const user = staff.find((s) => s.name === event.by);
      if (!user) {
        continue;
      }
      activity.push({
        id: `act-${activity.length + 1}`,
        at: event.at,
        userId: user.id,
        userName: user.name,
        action: event.status === 'PLACED' ? 'ORDER_CREATED' : 'ORDER_STATUS',
        entity: 'order',
        entityId: order.orderNumber,
        summary:
          event.status === 'PLACED'
            ? `Created ${order.source.toLowerCase()} order ${order.orderNumber}`
            : `Changed ${order.orderNumber} to ${event.status.replace(/_/g, ' ').toLowerCase()}`,
      });
    }
  }
  for (const payment of payments.filter((p) => p.kind === 'INSTALLMENT')) {
    const user = staff.find((s) => s.name === payment.recordedByName);
    activity.push({
      id: `act-${activity.length + 1}`,
      at: payment.createdAt,
      userId: user?.id ?? '',
      userName: payment.recordedByName,
      action: 'PAYMENT_RECORDED',
      entity: 'order',
      entityId: payment.orderNumber,
      summary: `Recorded Rs ${payment.amount.toLocaleString('en-PK')} for ${payment.orderNumber} (installment ${payment.installmentNumber})`,
    });
  }
  for (const user of staff) {
    if (user.lastLoginAt) {
      activity.push({
        id: `act-${activity.length + 1}`,
        at: user.lastLoginAt,
        userId: user.id,
        userName: user.name,
        action: 'LOGIN',
        entity: 'staff',
        entityId: user.id,
        summary: `${user.name} signed in`,
      });
    }
  }
  activity.sort((a, b) => b.at.localeCompare(a.at));

  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  payments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    products,
    categories,
    brands,
    banners,
    campaigns,
    orders,
    installments,
    payments,
    customers,
    staff,
    notifications,
    activity: activity.slice(0, 500),
    stockMoves,
    settings,
    pages: {
      about: structuredClone(SEED_ABOUT),
      faqs: structuredClone(SEED_FAQS),
      info: structuredClone(SEED_INFO_PAGES),
    },
    media: [],
    meta: { dailyJobsDate: today },
  };

  // ------------------------------------------------------------ helpers (hoisted)

  function actorFor(status: OrderStatus): string {
    switch (status) {
      case 'PLACED':
        return 'Customer';
      case 'DISPATCHED':
      case 'DELIVERED':
      case 'RETURNED':
        return salesStaff.name;
      case 'CANCELLED':
        return manager.name;
      default:
        return pick(verifiers).name;
    }
  }

  function verificationFor(status: OrderStatus, history: OrderStatusEvent[]): VerificationRecord {
    const record = emptyVerification();
    const verifiedAt = history.find((e) => e.status === 'VERIFIED')?.at;
    const startedAt = history.find((e) => e.status === 'VERIFICATION_PENDING')?.at;
    const officer = pick(verifiers).name;
    const call = (at: string, outcome: CallLog['outcome'], notes: string): CallLog => ({
      id: `call-${at}`,
      at,
      officerName: officer,
      outcome,
      notes,
    });
    if (verifiedAt) {
      record.checks = {
        cnicFront: true,
        cnicBack: true,
        cnicValid: true,
        phoneVerified: true,
        addressVerified: true,
        reference: true,
        incomeProof: rnd() < 0.4,
      };
      record.reference = {
        name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
        phone: `03${between(0, 4)}${digits(8)}`,
        relation: pick(REFERENCE_RELATIONS),
        cnic: '',
      };
      record.callLogs.push(
        call(verifiedAt, 'VERIFIED', 'Confirmed name, address and plan. Customer agreed to the terms.'),
      );
      record.documents = (['CNIC_FRONT', 'CNIC_BACK'] as const).map((kind) => ({
        id: `doc-${kind}-${verifiedAt}`,
        kind,
        name: kind === 'CNIC_FRONT' ? 'cnic-front.svg' : 'cnic-back.svg',
        url: `assets/images/admin/${kind === 'CNIC_FRONT' ? 'cnic-front' : 'cnic-back'}-sample.svg`,
        uploadedAt: verifiedAt,
        uploadedBy: officer,
      }));
    } else if (startedAt) {
      record.checks.phoneVerified = rnd() < 0.5;
      record.checks.cnicValid = rnd() < 0.5;
      record.callLogs.push(call(startedAt, pick(['NO_ANSWER', 'CALL_BACK'] as const), 'Will try again later today.'));
    }
    if (status === 'REJECTED') {
      record.callLogs.push(call(history[history.length - 1].at, 'DECLINED', 'Details could not be confirmed.'));
    }
    return record;
  }
}

function seedStaff(id: string, name: string, email: string, role: Role, now: Date): StoredStaff {
  return {
    id,
    name,
    email,
    phone: '03001234599',
    role,
    isActive: true,
    avatar: '',
    lastLoginAt: addDays(now, -1).toISOString(),
    createdAt: addDays(now, -200).toISOString(),
    password: 'Staff@123',
  };
}

function pickMethod(rnd: () => number): PaymentMethod {
  const roll = rnd();
  return roll < 0.4 ? 'CASH' : roll < 0.65 ? 'JAZZCASH' : roll < 0.85 ? 'EASYPAISA' : 'BANK_TRANSFER';
}

/** The order printed in the README and on the Track Order page ("Demo mode"). */
function demoOrder(products: AdminProduct[], verifier: StoredStaff, sales: StoredStaff): AdminOrder {
  const product = products.find((p) => p.id === 'mob-002') ?? products[0];
  const plan = product.installmentPlans.find((p) => p.tenureMonths === 12) ?? product.installmentPlans[0];
  const event = (status: OrderStatus, at: string, by: string): OrderStatusEvent => ({
    status,
    at,
    note: STATUS_NOTES[status],
    by,
  });
  const verification = emptyVerification();
  verification.checks = {
    ...verification.checks,
    cnicFront: true,
    cnicBack: true,
    cnicValid: true,
    phoneVerified: true,
    addressVerified: true,
    reference: true,
  };
  verification.reference = { name: 'Asif Khan', phone: '03211234567', relation: 'Brother', cnic: '' };
  verification.callLogs = [
    {
      id: 'call-demo',
      at: '2026-12-10T13:40:00.000Z',
      officerName: verifier.name,
      outcome: 'VERIFIED',
      notes: 'All details confirmed.',
    },
  ];
  return {
    id: 'ord-demo-1',
    orderNumber: 'SB-261210-4821',
    status: 'DISPATCHED',
    source: 'WEBSITE',
    customerId: 'cus-demo',
    customer: {
      fullName: 'Demo Customer',
      phone: '03001234567',
      cnic: '42101-1234567-1',
      city: 'Karachi',
      address: 'House 1, Block 2, Gulshan-e-Iqbal',
    },
    items: [
      {
        productId: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        categorySlug: product.categorySlug,
        image: product.images[0].src,
        price: product.price,
        quantity: 1,
        plan: { tenureMonths: plan.tenureMonths, advance: plan.advance, monthly: plan.monthly, total: plan.total },
      },
    ],
    totals: { advance: plan.advance, monthly: plan.monthly, total: plan.total, deliveryCharge: 0 },
    history: [
      event('PLACED', '2026-12-10T10:15:00.000Z', 'Customer'),
      event('VERIFICATION_PENDING', '2026-12-10T11:05:00.000Z', verifier.name),
      event('VERIFIED', '2026-12-10T13:40:00.000Z', verifier.name),
      event('APPROVED', '2026-12-11T09:05:00.000Z', verifier.name),
      event('DISPATCHED', '2026-12-12T11:30:00.000Z', sales.name),
    ],
    createdAt: '2026-12-10T10:15:00.000Z',
    estimatedDelivery: '2026-12-13',
    assignedTo: verifier.id,
    assignedToName: verifier.name,
    verification,
    notes: [],
    flags: [],
    closingReason: null,
  };
}
