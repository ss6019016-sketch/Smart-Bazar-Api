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

/**
 * Changes the stock of a product by `delta` and records the movement, in the caller's transaction.
 * The update is conditional, so two concurrent stock-outs can never take the stock below 0.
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
      select: { name: true, stockQuantity: true, stockStatus: true },
    })) ?? fail(404, 'Product not found');
  const changed = await tx.product.updateMany({
    where: { id: productId, stockQuantity: { gte: Math.max(0, -delta) } },
    data: { stockQuantity: { increment: delta } },
  });
  if (changed.count === 0) {
    fail(422, `Not enough stock for ${before.name}: ${before.stockQuantity} left.`);
  }
  const current = await tx.product.findUniqueOrThrow({ where: { id: productId } });
  const stockStatus = stockStatusFor(current.stockQuantity, current.lowStockThreshold);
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
  await notifyStockChange(tx, before, { ...current, stockStatus });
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
