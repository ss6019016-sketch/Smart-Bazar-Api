import type { Db } from '../../prisma/client.js';

export interface CampaignProductOffer {
  badgeImage: string;
  discountPercent: number;
}

type DealProductOffers = CampaignProductOffer & { products: readonly { id: string }[] };

/** The campaign running now (the one ending first when several overlap), with its product ids. */
export async function activeDeal(db: Db, now = new Date()) {
  return db.deal.findFirst({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: { endsAt: 'asc' },
    include: { products: { select: { id: true } } },
  });
}

export function campaignProductOffers(deals: readonly DealProductOffers[]): Map<string, CampaignProductOffer> {
  const offers = new Map<string, CampaignProductOffer>();
  for (const deal of deals) {
    for (const product of deal.products) {
      if (!offers.has(product.id)) {
        offers.set(product.id, { badgeImage: deal.badgeImage, discountPercent: deal.discountPercent });
      }
    }
  }
  return offers;
}

/** Products from every running campaign, preferring the campaign that ends first if they overlap. */
export async function activeDealProductOffers(db: Db, now = new Date()): Promise<Map<string, CampaignProductOffer>> {
  const deals = await db.deal.findMany({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: [{ endsAt: 'asc' }, { id: 'asc' }],
    select: { badgeImage: true, discountPercent: true, products: { select: { id: true } } },
  });
  return campaignProductOffers(deals);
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
