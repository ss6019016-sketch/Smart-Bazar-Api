import type { AdminCategory, Category } from '../../contracts/index.js';
import { type Db } from '../../prisma/client.js';

/**
 * Every category with its computed product count and price range (active products, including the
 * products of its sub-categories), in display order.
 */
export async function adminCategories(db: Db): Promise<AdminCategory[]> {
  const [categories, stats] = await Promise.all([
    db.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    db.product.groupBy({
      by: ['categoryId'],
      where: { isActive: true, deletedAt: null },
      _count: { _all: true },
      _min: { price: true },
      _max: { price: true },
    }),
  ]);
  const byCategory = new Map(stats.map((s) => [s.categoryId, s]));
  return categories.map((category) => {
    const ids = [category.id, ...categories.filter((c) => c.parentId === category.id).map((c) => c.id)];
    const own = ids.map((id) => byCategory.get(id)).filter((s) => s !== undefined);
    const count = own.reduce((sum, s) => sum + s._count._all, 0);
    const mins = own.map((s) => s._min.price).filter((p): p is number => p !== null);
    const maxs = own.map((s) => s._max.price).filter((p): p is number => p !== null);
    return {
      id: category.id,
      slug: category.slug,
      name: category.name,
      shortName: category.shortName,
      description: category.description,
      image: category.image,
      featuredBrands: category.featuredBrands,
      productCount: count,
      priceRange: { min: mins.length ? Math.min(...mins) : 0, max: maxs.length ? Math.max(...maxs) : 0 },
      isHot: category.isHot,
      sortOrder: category.sortOrder,
      parentId: category.parentId,
      showOnHome: category.showOnHome,
      isActive: category.isActive,
    };
  });
}

export function toPublicCategory(category: AdminCategory): Category {
  const { isActive: _active, ...rest } = category;
  return rest;
}

/** The slug plus the slugs of its active sub-categories (a parent category lists its children's products). */
export async function categoryWithChildren(db: Db, slug: string): Promise<string[]> {
  const parent = await db.category.findUnique({
    where: { slug },
    select: { children: { where: { isActive: true }, select: { slug: true } } },
  });
  return [slug, ...(parent?.children.map((c) => c.slug) ?? [])];
}
