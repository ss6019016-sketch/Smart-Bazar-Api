import type { AdminBanner, BannerInput, BannerLink } from '../../contracts/index.js';
import type { Banner, Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { logActivity } from '../system/audit.js';

function toAdminBanner(b: Banner): AdminBanner {
  const banner: AdminBanner = {
    id: b.id,
    placement: b.placement,
    eyebrow: b.eyebrow,
    title: b.title,
    subtitle: b.subtitle,
    ctaLabel: b.ctaLabel,
    link: b.link as unknown as BannerLink,
    image: b.image,
    imageAlt: b.imageAlt,
    imageWidth: b.imageWidth,
    imageHeight: b.imageHeight,
    isActive: b.isActive,
    sortOrder: b.sortOrder,
    startsAt: b.startsAt?.toISOString() ?? null,
    endsAt: b.endsAt?.toISOString() ?? null,
  };
  if (b.categorySlug) banner.categorySlug = b.categorySlug;
  if (b.imageMobile) banner.imageMobile = b.imageMobile;
  return banner;
}

export async function list(): Promise<AdminBanner[]> {
  const rows = await prisma.banner.findMany({ orderBy: [{ placement: 'asc' }, { sortOrder: 'asc' }] });
  return rows.map(toAdminBanner);
}

export async function save(actor: Express.AuthUser, id: string | null, input: BannerInput): Promise<AdminBanner> {
  return transaction(async (tx) => {
    const existing = id ? ((await tx.banner.findUnique({ where: { id } })) ?? fail(404, 'Banner not found')) : null;
    const data = {
      placement: input.placement,
      categorySlug: input.categorySlug || null,
      eyebrow: input.eyebrow,
      title: input.title,
      subtitle: input.subtitle,
      ctaLabel: input.ctaLabel,
      link: input.link as unknown as Prisma.InputJsonValue,
      image: input.image,
      imageMobile: input.imageMobile || null,
      imageAlt: input.imageAlt,
      imageWidth: input.imageWidth,
      imageHeight: input.imageHeight,
      isActive: input.isActive,
      sortOrder:
        input.sortOrder ||
        (existing ? existing.sortOrder : (await tx.banner.count({ where: { placement: input.placement } })) + 1),
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
    };
    const banner = existing
      ? await tx.banner.update({ where: { id: existing.id }, data })
      : await tx.banner.create({ data });
    await logActivity(
      tx,
      actor,
      'CATALOG_UPDATED',
      'banner',
      banner.id,
      `${existing ? 'Updated' : 'Created'} banner "${input.title}"`,
    );
    return toAdminBanner(banner);
  });
}

export async function remove(actor: Express.AuthUser, id: string): Promise<void> {
  await transaction(async (tx) => {
    const banner = (await tx.banner.findUnique({ where: { id } })) ?? fail(404, 'Banner not found');
    await tx.banner.delete({ where: { id } });
    await logActivity(tx, actor, 'CATALOG_UPDATED', 'banner', id, `Deleted banner "${banner.title}"`);
  });
}

/** PUT /admin/banners/order: the given ids get sort order 1, 2, 3... */
export async function reorder(actor: Express.AuthUser, ids: string[]): Promise<AdminBanner[]> {
  await transaction(async (tx) => {
    for (const [index, id] of ids.entries()) {
      await tx.banner.updateMany({ where: { id }, data: { sortOrder: index + 1 } });
    }
    await logActivity(tx, actor, 'CATALOG_UPDATED', 'banner', 'order', 'Reordered banners');
  });
  return list();
}
