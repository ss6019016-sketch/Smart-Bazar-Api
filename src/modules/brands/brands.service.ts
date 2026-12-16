import type { Brand, BrandInput } from '../../contracts/index.js';
import { prisma, transaction } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { slugify } from '../../utils/text.js';
import { logActivity } from '../system/audit.js';

export async function list(): Promise<Brand[]> {
  const rows = await prisma.brand.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { products: { where: { deletedAt: null } } } } },
  });
  return rows.map((b) => ({
    id: b.id,
    name: b.name,
    slug: b.slug,
    logo: b.logo,
    isActive: b.isActive,
    productCount: b._count.products,
  }));
}

/** Create or update a brand. Products reference the brand row, so a rename shows on them at once. */
export async function save(actor: Express.AuthUser, id: string | null, input: BrandInput): Promise<Brand> {
  const slug = slugify(input.slug || input.name);
  const saved = await transaction(async (tx) => {
    const existing = id ? ((await tx.brand.findUnique({ where: { id } })) ?? fail(404, 'Brand not found')) : null;
    const sameName = await tx.brand.findFirst({
      where: { name: { equals: input.name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (sameName && sameName.id !== id) fail(409, `The brand "${input.name}" already exists.`);
    const sameSlug = await tx.brand.findUnique({ where: { slug }, select: { id: true } });
    if (sameSlug && sameSlug.id !== id) fail(409, `Another brand already uses the link "${slug}".`);
    const data = { name: input.name, slug, logo: input.logo, isActive: input.isActive };
    const brand = existing
      ? await tx.brand.update({ where: { id: existing.id }, data })
      : await tx.brand.create({ data });
    await logActivity(
      tx,
      actor,
      'CATALOG_UPDATED',
      'brand',
      brand.id,
      `${existing ? 'Updated' : 'Created'} brand ${input.name}`,
    );
    return brand;
  });
  return (await list()).find((b) => b.id === saved.id) ?? fail(404, 'Brand not found');
}

export async function remove(actor: Express.AuthUser, id: string): Promise<void> {
  await transaction(async (tx) => {
    const brand = (await tx.brand.findUnique({ where: { id } })) ?? fail(404, 'Brand not found');
    if (await tx.product.count({ where: { brandId: id } }))
      fail(422, 'Products still use this brand. Change them first.');
    await tx.brand.delete({ where: { id } });
    await logActivity(tx, actor, 'CATALOG_UPDATED', 'brand', id, `Deleted brand ${brand.name}`);
  });
}
