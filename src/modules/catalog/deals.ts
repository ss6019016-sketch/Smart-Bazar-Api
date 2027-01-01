import type { Db } from '../../prisma/client.js';

type DealProductBadges = { badgeImage: string; products: readonly { id: string }[] };

/** The campaign running now (the one ending first when several overlap), with its product ids. */
export async function activeDeal(db: Db, now = new Date()) {
  return db.deal.findFirst({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: { endsAt: 'asc' },
    include: { products: { select: { id: true } } },
  });
}

export function campaignProductBadges(deals: readonly DealProductBadges[]): Map<string, string> {
  const badges = new Map<string, string>();
  for (const deal of deals) {
    for (const product of deal.products) {
      if (!badges.has(product.id)) {
        badges.set(product.id, deal.badgeImage);
      }
    }
  }
  return badges;
}

/** Products from every running campaign, preferring the campaign that ends first if they overlap. */
export async function activeDealProductBadges(db: Db, now = new Date()): Promise<Map<string, string>> {
  const deals = await db.deal.findMany({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: [{ endsAt: 'asc' }, { id: 'asc' }],
    select: { badgeImage: true, products: { select: { id: true } } },
  });
  return campaignProductBadges(deals);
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
