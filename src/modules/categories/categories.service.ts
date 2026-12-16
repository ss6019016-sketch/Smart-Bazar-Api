import type { AdminCategory, CategoryInput } from '../../contracts/index.js';
import { prisma, transaction } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { slugify } from '../../utils/text.js';
import { logActivity } from '../system/audit.js';
import { adminCategories } from './category.mapper.js';

export const list = (): Promise<AdminCategory[]> => adminCategories(prisma);

async function find(id: string): Promise<AdminCategory> {
  return (await list()).find((c) => c.id === id) ?? fail(404, 'Category not found');
}

/** Create (id null) or update a category. Renaming the slug keeps its products (they reference the id). */
export async function save(actor: Express.AuthUser, id: string | null, input: CategoryInput): Promise<AdminCategory> {
  const slug = slugify(input.slug || input.name);
  if (!slug) fail(422, 'Category name is required.');
  const saved = await transaction(async (tx) => {
    const existing = id ? ((await tx.category.findUnique({ where: { id } })) ?? fail(404, 'Category not found')) : null;
    const owner = await tx.category.findUnique({ where: { slug }, select: { id: true } });
    if (owner && owner.id !== id) fail(409, `Another category already uses the link "${slug}".`);
    if (input.parentId) {
      const parent = await tx.category.findUnique({
        where: { id: input.parentId },
        select: { id: true, parentId: true },
      });
      const hasChildren = id ? await tx.category.count({ where: { parentId: id } }) : 0;
      if (!parent || parent.id === id || parent.parentId || hasChildren) {
        fail(422, 'Choose a top-level category as the parent (two levels at most).');
      }
    }
    const data = {
      slug,
      name: input.name,
      shortName: input.shortName || input.name,
      description: input.description,
      image: input.image,
      featuredBrands: input.featuredBrands,
      isHot: input.isHot ?? false,
      sortOrder: input.sortOrder,
      parentId: input.parentId,
      showOnHome: input.showOnHome,
      isActive: input.isActive,
    };
    const category = existing
      ? await tx.category.update({ where: { id: existing.id }, data })
      : await tx.category.create({ data: { ...data, sortOrder: data.sortOrder || (await tx.category.count()) + 1 } });
    await logActivity(
      tx,
      actor,
      'CATALOG_UPDATED',
      'category',
      category.id,
      `${existing ? 'Updated' : 'Created'} category ${input.name}`,
    );
    return category;
  });
  return find(saved.id);
}

export async function remove(actor: Express.AuthUser, id: string): Promise<void> {
  await transaction(async (tx) => {
    const category = (await tx.category.findUnique({ where: { id } })) ?? fail(404, 'Category not found');
    if (await tx.category.count({ where: { parentId: id } })) fail(422, 'Move or delete the sub-categories first.');
    if (await tx.product.count({ where: { categoryId: id, deletedAt: null } })) {
      fail(422, 'This category still has products. Move them to another category first.');
    }
    if (await tx.product.count({ where: { categoryId: id } })) {
      fail(422, 'Deleted products of old orders still use this category. Hide it instead.');
    }
    await tx.category.delete({ where: { id } });
    await logActivity(tx, actor, 'CATALOG_UPDATED', 'category', id, `Deleted category ${category.name}`);
  });
}

/** PUT /admin/categories/order: the given ids get sort order 1, 2, 3... */
export async function reorder(actor: Express.AuthUser, ids: string[]): Promise<AdminCategory[]> {
  await transaction(async (tx) => {
    for (const [index, id] of ids.entries()) {
      await tx.category.updateMany({ where: { id }, data: { sortOrder: index + 1 } });
    }
    await logActivity(tx, actor, 'CATALOG_UPDATED', 'category', 'order', 'Reordered categories');
  });
  return list();
}
