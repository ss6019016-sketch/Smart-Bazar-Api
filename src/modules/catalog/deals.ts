import type { Db } from '../../prisma/client.js';

/** The campaign running now (the one ending first when several overlap), with its product ids. */
export async function activeDeal(db: Db, now = new Date()) {
  return db.deal.findFirst({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: { endsAt: 'asc' },
    include: { products: { select: { id: true } } },
  });
}

export async function activeDealIds(db: Db): Promise<Set<string>> {
  const deal = await activeDeal(db);
  return new Set(deal?.products.map((p) => p.id) ?? []);
}

/** The "Mega Deal" badge on the product form adds or removes the product from the running campaign. */
export async function syncDealMembership(db: Db, productId: string, inDeal: boolean): Promise<void> {
  const deal = await activeDeal(db);
  if (!deal || deal.products.some((p) => p.id === productId) === inDeal) {
    return;
  }
  await db.deal.update({
    where: { id: deal.id },
    data: { products: inDeal ? { connect: { id: productId } } : { disconnect: { id: productId } } },
  });
}
