import { randomBytes } from 'node:crypto';
import type { AdminProduct, ImportResult, Page, ProductBulkRequest, StockStatus } from '../../contracts/index.js';
import { stockStatusFor } from '../../domain/rules.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction, type Tx } from '../../prisma/client.js';
import { buildInstallmentPlans } from '../../utils/installment.js';
import { fail } from '../../utils/http-error.js';
import { clampPage, pageWindow, toPage } from '../../utils/pagination.js';
import { slugify } from '../../utils/text.js';
import { syncDealMembership } from '../catalog/deals.js';
import { productInclude, toAdminProduct } from '../catalog/product.mapper.js';
import { notifyStockChange } from '../inventory/stock.js';
import { getSettings } from '../settings/settings.service.js';
import { logActivity } from '../system/audit.js';
import type { ImportRowInput, ProductInputBody } from './products.schema.js';

export interface ProductListQuery {
  page?: number;
  pageSize?: number;
  sort?: { field: string; dir: 'asc' | 'desc' };
  search?: string;
  category?: string;
  brand?: string;
  stock?: StockStatus;
  active?: boolean;
}

const SORTS: Record<string, (dir: 'asc' | 'desc') => Prisma.ProductOrderByWithRelationInput> = {
  name: (dir) => ({ name: dir }),
  sku: (dir) => ({ sku: dir }),
  categorySlug: (dir) => ({ category: { slug: dir } }),
  brand: (dir) => ({ brand: { name: dir } }),
  price: (dir) => ({ price: dir }),
  stockQuantity: (dir) => ({ stockQuantity: dir }),
  isActive: (dir) => ({ isActive: dir }),
  createdAt: (dir) => ({ createdAt: dir }),
  updatedAt: (dir) => ({ updatedAt: dir }),
};

function whereOf(query: ProductListQuery): Prisma.ProductWhereInput {
  const words = (query.search ?? '').trim().split(/\s+/).filter(Boolean);
  return {
    deletedAt: null,
    ...(query.category ? { category: { slug: query.category } } : {}),
    ...(query.brand ? { brand: { name: query.brand } } : {}),
    ...(query.stock ? { stockStatus: query.stock } : {}),
    ...(query.active !== undefined ? { isActive: query.active } : {}),
    AND: words.map((word) => ({
      OR: [
        { name: { contains: word, mode: 'insensitive' } },
        { sku: { contains: word, mode: 'insensitive' } },
        { brand: { name: { contains: word, mode: 'insensitive' } } },
        { category: { slug: { contains: word, mode: 'insensitive' } } },
      ],
    })),
  };
}

function orderOf(query: ProductListQuery): Prisma.ProductOrderByWithRelationInput[] {
  const sort = query.sort && SORTS[query.sort.field] ? query.sort : { field: 'updatedAt', dir: 'desc' as const };
  return [SORTS[sort.field]!(sort.dir), { id: 'asc' }];
}

export async function list(query: ProductListQuery): Promise<Page<AdminProduct>> {
  const where = whereOf(query);
  const window = pageWindow(query.page, query.pageSize);
  const total = await prisma.product.count({ where });
  const page = clampPage(total, window.page, window.pageSize);
  const rows = await prisma.product.findMany({
    where,
    include: productInclude,
    orderBy: orderOf(query),
    skip: (page - 1) * window.pageSize,
    take: window.pageSize,
  });
  return toPage(rows.map(toAdminProduct), total, page, window.pageSize);
}

export async function exportAll(query: ProductListQuery): Promise<AdminProduct[]> {
  const rows = await prisma.product.findMany({
    where: whereOf(query),
    include: productInclude,
    orderBy: orderOf(query),
    take: 20_000,
  });
  return rows.map(toAdminProduct);
}

export async function get(id: string, db: Tx | typeof prisma = prisma): Promise<AdminProduct> {
  const row = await db.product.findFirst({ where: { id, deletedAt: null }, include: productInclude });
  return row ? toAdminProduct(row) : fail(404, 'Product not found');
}

// ---------------------------------------------------------------- helpers

async function categoryId(tx: Tx, slug: string): Promise<string> {
  const category = await tx.category.findUnique({ where: { slug }, select: { id: true } });
  return category?.id ?? fail(422, 'Choose a valid category.');
}

/** The brand with this name (any case); created on the fly when it does not exist yet. */
export async function brandId(tx: Tx, name: string): Promise<string> {
  const existing = await tx.brand.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) return existing.id;
  let slug = slugify(name) || 'brand';
  if (await tx.brand.findUnique({ where: { slug } })) slug = `${slug}-${randomBytes(2).toString('hex')}`;
  const created = await tx.brand.create({ data: { name, slug }, select: { id: true } });
  return created.id;
}

async function assertUnique(tx: Tx, sku: string, slug: string, exceptId: string | null): Promise<void> {
  const skuOwner = await tx.product.findFirst({
    where: { sku: { equals: sku, mode: 'insensitive' } },
    select: { id: true },
  });
  if (skuOwner && skuOwner.id !== exceptId) fail(409, `SKU "${sku}" is already used by another product.`);
  const slugOwner = await tx.product.findUnique({ where: { slug }, select: { id: true } });
  if (slugOwner && slugOwner.id !== exceptId) fail(409, `The link "${slug}" is already used by another product.`);
}

/** Plans with the total recalculated on the server (advance + monthly x tenure). */
function plansOf(input: ProductInputBody) {
  return input.installmentPlans.map((plan, position) => ({
    tenureMonths: plan.tenureMonths,
    advance: plan.advance,
    monthly: plan.monthly,
    total: plan.advance + plan.monthly * plan.tenureMonths,
    isPopular: plan.isPopular ?? false,
    position,
  }));
}

async function writeChildren(tx: Tx, productId: string, input: ProductInputBody): Promise<void> {
  await tx.productImage.deleteMany({ where: { productId } });
  await tx.productInstallmentPlan.deleteMany({ where: { productId } });
  await tx.productSpec.deleteMany({ where: { productId } });
  await tx.productImage.createMany({
    data: input.images.map((image, position) => ({ productId, src: image.src, alt: image.alt, position })),
  });
  await tx.productInstallmentPlan.createMany({ data: plansOf(input).map((plan) => ({ ...plan, productId })) });
  await tx.productSpec.createMany({
    data: input.specs.flatMap((group, groupPosition) =>
      group.items.map((item, position) => ({
        productId,
        group: group.group,
        label: item.label,
        value: item.value,
        groupPosition,
        position,
      })),
    ),
  });
}

function scalarData(input: ProductInputBody, slug: string, reserved = 0) {
  return {
    slug,
    sku: input.sku,
    name: input.name,
    shortDescription: input.shortDescription,
    description: input.description,
    highlights: input.highlights,
    price: input.price,
    oldPrice: input.oldPrice && input.oldPrice > input.price ? input.oldPrice : null,
    tags: input.tags,
    warranty: input.warranty,
    stockQuantity: input.stockQuantity,
    lowStockThreshold: input.lowStockThreshold,
    stockStatus: stockStatusFor(input.stockQuantity - reserved, input.lowStockThreshold),
    isActive: input.isActive,
    seoTitle: input.seo.title || input.name,
    seoDescription: input.seo.description || input.shortDescription,
  };
}

// ---------------------------------------------------------------- writes

export async function create(actor: Express.AuthUser, input: ProductInputBody): Promise<AdminProduct> {
  return transaction(async (tx) => {
    const slug = slugify(input.slug || input.name);
    await assertUnique(tx, input.sku, slug, null);
    const product = await tx.product.create({
      data: {
        ...scalarData(input, slug),
        brandId: await brandId(tx, input.brand),
        categoryId: await categoryId(tx, input.categorySlug),
      },
    });
    await writeChildren(tx, product.id, input);
    if (input.stockQuantity > 0) {
      await tx.stockMovement.create({
        data: {
          productId: product.id,
          quantity: input.stockQuantity,
          balanceAfter: input.stockQuantity,
          reason: 'OPENING',
          note: 'Opening stock',
          byId: actor.id,
          byName: actor.name,
        },
      });
    }
    await syncDealMembership(tx, product.id, input.tags.includes('mega-deal'));
    await logActivity(tx, actor, 'PRODUCT_CREATED', 'product', product.id, `Created product ${product.name}`);
    return get(product.id, tx);
  });
}

export async function update(actor: Express.AuthUser, id: string, input: ProductInputBody): Promise<AdminProduct> {
  return transaction(async (tx) => {
    const existing = (await tx.product.findFirst({ where: { id, deletedAt: null } })) ?? fail(404, 'Product not found');
    if (input.stockQuantity < existing.reservedQuantity) {
      fail(422, `${existing.reservedQuantity} units are held for approved orders: stock cannot go below that.`);
    }
    const slug = slugify(input.slug || input.name);
    await assertUnique(tx, input.sku, slug, id);
    const data = scalarData(input, slug, existing.reservedQuantity);
    await tx.product.update({
      where: { id },
      data: { ...data, brandId: await brandId(tx, input.brand), categoryId: await categoryId(tx, input.categorySlug) },
    });
    await writeChildren(tx, id, input);
    const stockChange = input.stockQuantity - existing.stockQuantity;
    if (stockChange !== 0) {
      await tx.stockMovement.create({
        data: {
          productId: id,
          quantity: stockChange,
          balanceAfter: input.stockQuantity,
          reason: 'CORRECTION',
          note: 'Changed on the product form',
          byId: actor.id,
          byName: actor.name,
        },
      });
    }
    await syncDealMembership(tx, id, input.tags.includes('mega-deal'));
    if (existing.price !== input.price) {
      const rs = (n: number) => `Rs ${n.toLocaleString('en-PK')}`;
      await logActivity(
        tx,
        actor,
        'PRICE_CHANGED',
        'product',
        id,
        `${input.name}: price ${rs(existing.price)} → ${rs(input.price)}`,
      );
    } else {
      await logActivity(tx, actor, 'PRODUCT_UPDATED', 'product', id, `Updated product ${input.name}`);
    }
    await notifyStockChange(tx, existing, {
      name: input.name,
      sku: input.sku,
      stockQuantity: data.stockQuantity,
      stockStatus: data.stockStatus,
    });
    return get(id, tx);
  });
}

/** Copy of a product: hidden, no stock, new SKU and link (`-C1`, `-copy-1`). */
export async function duplicate(actor: Express.AuthUser, id: string): Promise<AdminProduct> {
  const source = await get(id);
  let copy = 1;
  while (
    await prisma.product.findFirst({
      where: { OR: [{ sku: `${source.sku}-C${copy}` }, { slug: `${source.slug}-copy-${copy}` }] },
    })
  ) {
    copy++;
  }
  return create(actor, {
    name: `${source.name} (Copy ${copy})`,
    slug: `${source.slug}-copy-${copy}`,
    sku: `${source.sku}-C${copy}`,
    brand: source.brand,
    categorySlug: source.categorySlug,
    shortDescription: source.shortDescription,
    description: source.description,
    highlights: source.highlights,
    images: source.images,
    price: source.price,
    oldPrice: source.oldPrice ?? null,
    installmentPlans: source.installmentPlans,
    specs: source.specs,
    tags: source.tags.filter((tag) => tag !== 'mega-deal'),
    warranty: source.warranty,
    stockQuantity: 0,
    lowStockThreshold: source.lowStockThreshold,
    isActive: false,
    seo: source.seo,
  });
}

/** Soft delete: the row stays for old orders; SKU and link are freed for reuse. */
async function softDelete(tx: Tx, id: string): Promise<{ name: string }> {
  const product = (await tx.product.findFirst({ where: { id, deletedAt: null } })) ?? fail(404, 'Product not found');
  const suffix = `~deleted-${Date.now().toString(36)}`;
  await tx.product.update({
    where: { id },
    data: {
      deletedAt: new Date(),
      isActive: false,
      sku: `${product.sku}${suffix}`,
      slug: `${product.slug}${suffix}`,
      deals: { set: [] },
    },
  });
  return product;
}

export async function remove(actor: Express.AuthUser, id: string): Promise<void> {
  await transaction(async (tx) => {
    const product = await softDelete(tx, id);
    await logActivity(tx, actor, 'PRODUCT_DELETED', 'product', id, `Deleted product ${product.name}`);
  });
}

export async function bulk(actor: Express.AuthUser, request: ProductBulkRequest): Promise<number> {
  const ids = [...new Set(request.ids)];
  return transaction(async (tx) => {
    const found = await tx.product.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true } });
    const existing = found.map((p) => p.id);
    if (request.action === 'delete') {
      for (const id of existing) await softDelete(tx, id);
    } else if (request.action === 'category') {
      const id = await categoryId(tx, request.categorySlug ?? '');
      await tx.product.updateMany({ where: { id: { in: existing } }, data: { categoryId: id } });
    } else {
      await tx.product.updateMany({
        where: { id: { in: existing } },
        data: { isActive: request.action === 'activate' },
      });
    }
    await logActivity(
      tx,
      actor,
      request.action === 'delete' ? 'PRODUCT_DELETED' : 'PRODUCT_UPDATED',
      'product',
      existing.join(',').slice(0, 1000),
      `Bulk ${request.action} on ${existing.length} products`,
    );
    return existing.length;
  });
}

/**
 * Imports CSV rows matched on SKU: existing products are updated, new SKUs are created with plans
 * built from the price and advance (settings tenures and markup). Bad rows are reported, not fatal.
 */
export async function importRows(actor: Express.AuthUser, rows: ImportRowInput[]): Promise<ImportResult> {
  const settings = await getSettings();
  const result: ImportResult = { created: 0, updated: 0, errors: [] };
  const categories = new Map(
    (await prisma.category.findMany({ select: { id: true, slug: true } })).map((c) => [c.slug, c.id]),
  );

  await transaction(async (tx) => {
    for (const [index, row] of rows.entries()) {
      const line = `Row ${index + 2}`;
      if (!row.sku || !row.name || !row.brand) {
        result.errors.push(`${line}: SKU, name and brand are required.`);
        continue;
      }
      const category = categories.get(row.categorySlug);
      if (!category) {
        result.errors.push(`${line}: unknown category "${row.categorySlug}".`);
        continue;
      }
      if (
        ![row.price, row.advance, row.stockQuantity].every(Number.isInteger) ||
        row.price <= 0 ||
        row.advance < 0 ||
        row.advance > row.price ||
        row.stockQuantity < 0
      ) {
        result.errors.push(`${line}: check price, advance (must be ≤ price) and stock.`);
        continue;
      }
      const plans = buildInstallmentPlans(row.price, row.advance, settings.defaultTenures, 12, settings.markup).map(
        (plan, position) => ({
          tenureMonths: plan.tenureMonths,
          advance: plan.advance,
          monthly: plan.monthly,
          total: plan.total,
          isPopular: plan.isPopular ?? false,
          position,
        }),
      );
      const brand = await brandId(tx, row.brand);
      const existing = await tx.product.findFirst({
        where: { sku: { equals: row.sku, mode: 'insensitive' }, deletedAt: null },
        include: { installmentPlans: { orderBy: { position: 'asc' } } },
      });
      if (existing) {
        const samePlans = existing.price === row.price && existing.installmentPlans[0]?.advance === row.advance;
        await tx.product.update({
          where: { id: existing.id },
          data: {
            name: row.name,
            brandId: brand,
            categoryId: category,
            price: row.price,
            stockQuantity: Math.max(row.stockQuantity, existing.reservedQuantity),
            stockStatus: stockStatusFor(
              Math.max(row.stockQuantity, existing.reservedQuantity) - existing.reservedQuantity,
              existing.lowStockThreshold,
            ),
            isActive: row.isActive,
          },
        });
        if (!samePlans) {
          await tx.productInstallmentPlan.deleteMany({ where: { productId: existing.id } });
          await tx.productInstallmentPlan.createMany({
            data: plans.map((plan) => ({ ...plan, productId: existing.id })),
          });
        }
        if (row.stockQuantity !== existing.stockQuantity) {
          await tx.stockMovement.create({
            data: {
              productId: existing.id,
              quantity: row.stockQuantity - existing.stockQuantity,
              balanceAfter: row.stockQuantity,
              reason: 'CORRECTION',
              note: 'Product import',
              byId: actor.id,
              byName: actor.name,
            },
          });
        }
        result.updated++;
      } else {
        let slug = slugify(row.name);
        let n = 1;
        while (await tx.product.findUnique({ where: { slug }, select: { id: true } }))
          slug = `${slugify(row.name)}-${++n}`;
        const created = await tx.product.create({
          data: {
            slug,
            sku: row.sku,
            name: row.name,
            brandId: brand,
            categoryId: category,
            shortDescription: row.name,
            price: row.price,
            warranty: '1 year official warranty',
            stockQuantity: row.stockQuantity,
            lowStockThreshold: 5,
            stockStatus: stockStatusFor(row.stockQuantity, 5),
            isActive: row.isActive,
            seoTitle: row.name,
            seoDescription: row.name,
            images: { create: [{ src: 'assets/images/products/placeholder.svg', alt: row.name, position: 0 }] },
            installmentPlans: { create: plans },
          },
        });
        if (row.stockQuantity > 0) {
          await tx.stockMovement.create({
            data: {
              productId: created.id,
              quantity: row.stockQuantity,
              balanceAfter: row.stockQuantity,
              reason: 'OPENING',
              note: 'Product import',
              byId: actor.id,
              byName: actor.name,
            },
          });
        }
        result.created++;
      }
    }
    await logActivity(
      tx,
      actor,
      'PRODUCT_UPDATED',
      'product',
      'import',
      `Imported products: ${result.created} created, ${result.updated} updated`,
    );
  });
  return result;
}
