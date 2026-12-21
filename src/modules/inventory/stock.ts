import type { StockMovementReason } from '../../contracts/index.js';
import { stockStatusFor } from '../../domain/rules.js';
import type { Tx } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { type Actor, logActivity, notify } from '../system/audit.js';

/** Raises a LOW_STOCK notification when a product becomes low or out of stock. */
export async function notifyStockChange(
  tx: Tx,
  before: { stockStatus: string },
  after: { name: string; sku: string; stockQuantity: number; stockStatus: string },
): Promise<void> {
  if (after.stockStatus !== 'in_stock' && after.stockStatus !== before.stockStatus) {
    await notify(tx, {
      type: 'LOW_STOCK',
      title: after.stockStatus === 'out_of_stock' ? `${after.name} is out of stock` : `${after.name} is running low`,
      message: `${after.stockQuantity} left (SKU ${after.sku}).`,
      link: '/admin/inventory',
    });
  }
}

/** Units that can still be sold: on the shelf minus those held for approved orders. */
export function availableOf(product: { stockQuantity: number; reservedQuantity: number }): number {
  return product.stockQuantity - product.reservedQuantity;
}

/** Recomputes the stored stock status (it follows the available quantity) and notifies on a change. */
async function refreshStockStatus(tx: Tx, productId: string, before: { stockStatus: string }): Promise<void> {
  const current = await tx.product.findUniqueOrThrow({ where: { id: productId } });
  const stockStatus = stockStatusFor(availableOf(current), current.lowStockThreshold);
  if (stockStatus !== current.stockStatus) {
    await tx.product.update({ where: { id: productId }, data: { stockStatus } });
  }
  await notifyStockChange(tx, before, { ...current, stockQuantity: availableOf(current), stockStatus });
}

/**
 * Holds `quantity` units for an approved order. Conditional in one statement, so two approvals at the
 * same moment can never hold more than is on the shelf (422 for the one that comes second).
 */
export async function reserveStock(tx: Tx, productId: string, quantity: number, name: string): Promise<void> {
  const before = await tx.product.findUnique({
    where: { id: productId },
    select: { stockQuantity: true, reservedQuantity: true, stockStatus: true },
  });
  const changed = await tx.$executeRaw`
    UPDATE "Product" SET "reservedQuantity" = "reservedQuantity" + ${quantity}, "updatedAt" = now()
    WHERE "id" = ${productId} AND "stockQuantity" - "reservedQuantity" >= ${quantity}`;
  if (changed === 0 || !before) {
    fail(422, `Not enough stock to approve ${name}: ${before ? Math.max(0, availableOf(before)) : 0} available.`);
  }
  await refreshStockStatus(tx, productId, before);
}

/**
 * Gives back units held for an order (cancelled after approval, or turned into a sale on dispatch).
 * On dispatch the caller moves the stock right after, which refreshes the status: `refresh: false`.
 */
export async function releaseStock(tx: Tx, productId: string, quantity: number, refresh = true): Promise<void> {
  const before = await tx.product.findUnique({ where: { id: productId }, select: { stockStatus: true } });
  if (!before) return;
  await tx.$executeRaw`
    UPDATE "Product" SET "reservedQuantity" = GREATEST("reservedQuantity" - ${quantity}, 0), "updatedAt" = now()
    WHERE "id" = ${productId}`;
  if (refresh) await refreshStockStatus(tx, productId, before);
}

/**
 * Changes the stock of a product by `delta` and records the movement, in the caller's transaction.
 * The update is conditional, so two concurrent stock-outs can never take the stock below 0, and a
 * stock-out never takes units held for approved orders.
 */
export async function moveStock(
  tx: Tx,
  productId: string,
  delta: number,
  reason: StockMovementReason,
  note: string,
  actor: Actor,
  orderNumber?: string,
): Promise<void> {
  const before =
    (await tx.product.findUnique({
      where: { id: productId },
      select: { name: true, stockQuantity: true, reservedQuantity: true, stockStatus: true },
    })) ?? fail(404, 'Product not found');
  const changed = await tx.$executeRaw`
    UPDATE "Product" SET "stockQuantity" = "stockQuantity" + ${delta}, "updatedAt" = now()
    WHERE "id" = ${productId} AND "stockQuantity" - "reservedQuantity" >= ${Math.max(0, -delta)}`;
  if (changed === 0) {
    const free = before.stockQuantity - before.reservedQuantity;
    fail(
      422,
      before.reservedQuantity > 0
        ? `Not enough stock for ${before.name}: ${free} available (${before.reservedQuantity} held for approved orders).`
        : `Not enough stock for ${before.name}: ${before.stockQuantity} left.`,
    );
  }
  const current = await tx.product.findUniqueOrThrow({ where: { id: productId } });
  const stockStatus = stockStatusFor(availableOf(current), current.lowStockThreshold);
  if (stockStatus !== current.stockStatus) {
    await tx.product.update({ where: { id: productId }, data: { stockStatus } });
  }
  await tx.stockMovement.create({
    data: {
      productId,
      quantity: delta,
      balanceAfter: current.stockQuantity,
      reason,
      note,
      orderNumber: orderNumber ?? null,
      byId: actor.id || null,
      byName: actor.name,
    },
  });
  await notifyStockChange(tx, before, { ...current, stockQuantity: availableOf(current), stockStatus });
  if (reason !== 'SALE' && reason !== 'RETURN') {
    await logActivity(
      tx,
      actor,
      'STOCK_ADJUSTED',
      'product',
      productId,
      `${delta > 0 ? 'Stock in' : 'Stock out'} ${Math.abs(delta)} × ${current.name} (${reason.toLowerCase()})`,
    );
  }
}
