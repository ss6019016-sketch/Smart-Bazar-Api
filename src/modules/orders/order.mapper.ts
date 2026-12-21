import type {
  AdminOrder,
  CallOutcome,
  DocumentKind,
  GuarantorDetails,
  Order,
  OrderFlag,
} from '../../contracts/index.js';
import { STATUS_NOTES } from '../../domain/rules.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { fromDbDate } from '../../utils/dates.js';
import { firstName, maskPhone } from '../../utils/text.js';
import { documentUrl } from '../uploads/document-url.js';

export const orderInclude = {
  items: { orderBy: { position: 'asc' } },
  history: { orderBy: [{ at: 'asc' }, { id: 'asc' }] },
  notes: { orderBy: { at: 'desc' } },
  verification: true,
  callLogs: { orderBy: { at: 'desc' } },
  documents: { where: { deletedAt: null }, orderBy: { uploadedAt: 'asc' } },
  assignedTo: { select: { id: true, name: true } },
} satisfies Prisma.OrderInclude;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function toAdminOrder(row: OrderRow): AdminOrder {
  const v = row.verification;
  const customer: AdminOrder['customer'] = {
    fullName: row.customerName,
    phone: row.customerPhone,
    city: row.customerCity,
    address: row.customerAddress,
  };
  if (row.customerCnic) customer.cnic = row.customerCnic;
  if (row.customerNotes) customer.notes = row.customerNotes;
  const order: AdminOrder = {
    id: row.id,
    orderNumber: row.orderNumber,
    status: row.status,
    customer,
    items: row.items.map((item) => ({
      productId: item.productId ?? '',
      slug: item.slug,
      name: item.name,
      brand: item.brand,
      categorySlug: item.categorySlug,
      image: item.image,
      price: item.price,
      quantity: item.quantity,
      plan: { tenureMonths: item.tenureMonths, advance: item.advance, monthly: item.monthly, total: item.total },
    })),
    totals: { advance: row.advance, monthly: row.monthly, total: row.total, deliveryCharge: row.deliveryCharge },
    history: row.history.map((event) => ({
      status: event.status,
      at: event.at.toISOString(),
      note: event.note,
      by: event.byName,
    })),
    createdAt: row.createdAt.toISOString(),
    estimatedDelivery: fromDbDate(row.estimatedDelivery),
    source: row.source,
    customerId: row.customerId,
    assignedTo: row.assignedTo?.id ?? null,
    assignedToName: row.assignedTo?.name ?? null,
    verification: {
      checks: {
        cnicFront: v?.cnicFront ?? false,
        cnicBack: v?.cnicBack ?? false,
        cnicValid: v?.cnicValid ?? false,
        phoneVerified: v?.phoneVerified ?? false,
        addressVerified: v?.addressVerified ?? false,
        reference: v?.reference ?? false,
        incomeProof: v?.incomeProof ?? false,
      },
      reference: (v?.guarantor as GuarantorDetails | null | undefined) ?? null,
      callLogs: row.callLogs.map((log) => ({
        id: log.id,
        at: log.at.toISOString(),
        officerName: log.officerName,
        outcome: log.outcome as CallOutcome,
        notes: log.notes,
      })),
      documents: row.documents.map((doc) => ({
        id: doc.id,
        kind: doc.kind as DocumentKind,
        name: doc.name,
        url: documentUrl(doc),
        uploadedAt: doc.uploadedAt.toISOString(),
        uploadedBy: doc.uploadedBy,
      })),
    },
    notes: row.notes.map((note) => ({
      id: note.id,
      at: note.at.toISOString(),
      authorName: note.authorName,
      text: note.text,
    })),
    flags: row.flags as OrderFlag[],
    closingReason: row.closingReason,
  };
  if (row.deliveredAt) order.deliveredAt = row.deliveredAt.toISOString();
  return order;
}

/**
 * The order as the customer may see it (order success page, Track Order). No CNIC, no address,
 * a masked phone, no internal notes or staff names: the timeline shows the standard customer notes.
 */
export function toPublicOrder(row: OrderRow): Order {
  const admin = toAdminOrder(row);
  const order: Order = {
    id: admin.id,
    orderNumber: admin.orderNumber,
    status: admin.status,
    customer: {
      // First name only: the public views must not reveal who placed an order.
      fullName: firstName(admin.customer.fullName),
      phone: maskPhone(admin.customer.phone),
      city: admin.customer.city,
      address: '',
    },
    items: admin.items,
    totals: admin.totals,
    history: admin.history.map((event) => ({
      status: event.status,
      at: event.at,
      note: STATUS_NOTES[event.status],
      by: '',
    })),
    createdAt: admin.createdAt,
    estimatedDelivery: admin.estimatedDelivery,
  };
  if (admin.deliveredAt) order.deliveredAt = admin.deliveredAt;
  return order;
}
