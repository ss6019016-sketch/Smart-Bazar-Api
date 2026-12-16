import type {
  AdminProduct,
  Page,
  StockAdjustmentRequest,
  StockMovement,
  StockMovementReason,
} from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction } from '../../prisma/client.js';
import { endOfDayExclusive, startOfDay } from '../../utils/dates.js';
import { fail } from '../../utils/http-error.js';
import { clampPage, pageWindow, toPage } from '../../utils/pagination.js';
import { productInclude, toAdminProduct } from '../catalog/product.mapper.js';
import * as products from '../products/products.service.js';
import { moveStock } from './stock.js';

export interface MovementQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  sort?: { field: string; dir: 'asc' | 'desc' };
  productId?: string;
  from?: string;
  to?: string;
}

/** POST /admin/inventory/adjustments: stock in / out with a reason; returns the updated product. */
export async function adjust(actor: Express.AuthUser, request: StockAdjustmentRequest): Promise<AdminProduct> {
  const delta = request.direction === 'IN' ? request.quantity : -request.quantity;
  await transaction(async (tx) => {
    const exists = await tx.product.findFirst({
      where: { id: request.productId, deletedAt: null },
      select: { id: true },
    });
    if (!exists) fail(404, 'Product not found');
    await moveStock(tx, request.productId, delta, request.reason, request.note.trim(), actor);
  });
  return products.get(request.productId);
}

export async function movements(query: MovementQuery): Promise<Page<StockMovement>> {
  const words = (query.search ?? '').trim().split(/\s+/).filter(Boolean);
  const where: Prisma.StockMovementWhereInput = {
    ...(query.productId ? { productId: query.productId } : {}),
    at: {
      ...(query.from ? { gte: startOfDay(query.from) } : {}),
      ...(query.to ? { lt: endOfDayExclusive(query.to) } : {}),
    },
    AND: words.map((word) => ({
      OR: [
        { product: { name: { contains: word, mode: 'insensitive' } } },
        { product: { sku: { contains: word, mode: 'insensitive' } } },
        { orderNumber: { contains: word, mode: 'insensitive' } },
        { note: { contains: word, mode: 'insensitive' } },
      ],
    })),
  };
  const window = pageWindow(query.page, query.pageSize);
  const total = await prisma.stockMovement.count({ where });
  const page = clampPage(total, window.page, window.pageSize);
  const dir = query.sort?.dir ?? 'desc';
  const rows = await prisma.stockMovement.findMany({
    where,
    include: { product: { select: { name: true, sku: true } } },
    orderBy: query.sort?.field === 'quantity' ? [{ quantity: dir }, { at: 'desc' }] : [{ at: dir }, { id: 'asc' }],
    skip: (page - 1) * window.pageSize,
    take: window.pageSize,
  });
  const items = rows.map((m) => {
    const movement: StockMovement = {
      id: m.id,
      productId: m.productId,
      productName: m.product.name,
      sku: m.product.sku.replace(/~deleted-.*$/, ''),
      quantity: m.quantity,
      balanceAfter: m.balanceAfter,
      reason: m.reason as StockMovementReason,
      note: m.note,
      at: m.at.toISOString(),
      byName: m.byName,
    };
    if (m.orderNumber) movement.orderNumber = m.orderNumber;
    return movement;
  });
  return toPage(items, total, page, window.pageSize);
}

/** GET /admin/inventory/low-stock: products at or below their threshold, emptiest first. */
export async function lowStock(): Promise<AdminProduct[]> {
  const rows = await prisma.product.findMany({
    where: { deletedAt: null, stockStatus: { in: ['low_stock', 'out_of_stock'] } },
    include: productInclude,
    orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
  });
  return rows.map(toAdminProduct);
}
