import type { AdminCampaign, CampaignInput } from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { DEAL_LINK } from '../catalog/catalog.service.js';
import { logActivity } from '../system/audit.js';

type DealRow = Prisma.DealGetPayload<{ include: { products: { select: { id: true } } } }>;

function toCampaign(deal: DealRow): AdminCampaign {
  return {
    id: deal.id,
    title: deal.title,
    subtitle: deal.subtitle,
    startsAt: deal.startsAt.toISOString(),
    endsAt: deal.endsAt.toISOString(),
    link: DEAL_LINK,
    discountPercent: deal.discountPercent,
    productIds: deal.products.map((p) => p.id),
    bannerImage: deal.bannerImage,
    badgeImage: deal.badgeImage,
    isActive: deal.isActive,
  };
}

export async function list(): Promise<AdminCampaign[]> {
  const rows = await prisma.deal.findMany({
    orderBy: { startsAt: 'desc' },
    include: { products: { select: { id: true } } },
  });
  return rows.map(toCampaign);
}

export async function save(actor: Express.AuthUser, id: string | null, input: CampaignInput): Promise<AdminCampaign> {
  return transaction(async (tx) => {
    const existing = id ? ((await tx.deal.findUnique({ where: { id } })) ?? fail(404, 'Campaign not found')) : null;
    const products = await tx.product.findMany({
      where: { id: { in: input.productIds }, deletedAt: null },
      select: { id: true },
    });
    if (products.length !== new Set(input.productIds).size) fail(422, 'One of the deal products no longer exists.');
    const data = {
      title: input.title,
      subtitle: input.subtitle,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      discountPercent: input.discountPercent,
      bannerImage: input.bannerImage,
      badgeImage: input.badgeImage,
      isActive: input.isActive,
    };
    const connect = products.map((p) => ({ id: p.id }));
    const deal = existing
      ? await tx.deal.update({
          where: { id: existing.id },
          data: { ...data, products: { set: connect } },
          include: { products: { select: { id: true } } },
        })
      : await tx.deal.create({
          data: { ...data, products: { connect } },
          include: { products: { select: { id: true } } },
        });
    await logActivity(
      tx,
      actor,
      'CATALOG_UPDATED',
      'campaign',
      deal.id,
      `${existing ? 'Updated' : 'Created'} deal "${input.title}"`,
    );
    return toCampaign(deal);
  });
}

export async function remove(actor: Express.AuthUser, id: string): Promise<void> {
  await transaction(async (tx) => {
    const deal = (await tx.deal.findUnique({ where: { id } })) ?? fail(404, 'Campaign not found');
    await tx.deal.delete({ where: { id } });
    await logActivity(tx, actor, 'CATALOG_UPDATED', 'campaign', id, `Deleted deal "${deal.title}"`);
  });
}
