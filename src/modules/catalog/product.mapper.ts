import type { AdminProduct, InstallmentPlan, Product, ProductTag, SpecGroup } from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { CampaignProductOffer } from './deals.js';

export const productInclude = {
  brand: { select: { name: true } },
  category: { select: { slug: true } },
  images: { orderBy: { position: 'asc' } },
  installmentPlans: { orderBy: { position: 'asc' } },
  specs: { orderBy: [{ groupPosition: 'asc' }, { position: 'asc' }] },
} satisfies Prisma.ProductInclude;

export type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

/** Products the public site may see: visible, not deleted, in a visible category. */
export const publicProductWhere = {
  isActive: true,
  deletedAt: null,
  category: { isActive: true },
} satisfies Prisma.ProductWhereInput;

function toSpecGroups(specs: ProductRow['specs']): SpecGroup[] {
  const groups: SpecGroup[] = [];
  for (const spec of specs) {
    let group = groups.find((g) => g.group === spec.group);
    if (!group) {
      group = { group: spec.group, items: [] };
      groups.push(group);
    }
    group.items.push({ label: spec.label, value: spec.value });
  }
  return groups;
}

export function toPlans(plans: ProductRow['installmentPlans']): InstallmentPlan[] {
  return plans.map((p) => ({
    tenureMonths: p.tenureMonths,
    advance: p.advance,
    monthly: p.monthly,
    total: p.total,
    isPopular: p.isPopular,
  }));
}

export function toAdminProduct(row: ProductRow): AdminProduct {
  const product: AdminProduct = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand.name,
    categorySlug: row.category.slug,
    shortDescription: row.shortDescription,
    description: row.description,
    highlights: row.highlights,
    images: row.images.map((image) => ({ src: image.src, alt: image.alt })),
    price: row.price,
    installmentPlans: toPlans(row.installmentPlans),
    stockStatus: row.stockStatus,
    specs: toSpecGroups(row.specs),
    tags: row.tags as ProductTag[],
    rating: row.rating,
    reviewCount: row.reviewCount,
    warranty: row.warranty,
    createdAt: row.createdAt.toISOString(),
    sku: row.sku,
    stockQuantity: row.stockQuantity,
    reservedQuantity: row.reservedQuantity,
    lowStockThreshold: row.lowStockThreshold,
    isActive: row.isActive,
    seo: { title: row.seoTitle, description: row.seoDescription },
    updatedAt: row.updatedAt.toISOString(),
  };
  if (row.oldPrice !== null) product.oldPrice = row.oldPrice;
  return product;
}

/**
 * The public `Product`: admin fields removed, and the "mega-deal" badge shown only while the product
 * is in the running deal campaign.
 */
export function toPublicProduct(row: ProductRow, dealOffers: ReadonlyMap<string, CampaignProductOffer>): Product {
  const tags = (row.tags as ProductTag[]).filter((tag) => tag !== 'mega-deal');
  const offer = dealOffers.get(row.id);
  const product: Product = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand.name,
    categorySlug: row.category.slug,
    shortDescription: row.shortDescription,
    description: row.description,
    highlights: row.highlights,
    images: row.images.map((image) => ({ src: image.src, alt: image.alt })),
    price: row.price,
    installmentPlans: toPlans(row.installmentPlans),
    stockStatus: row.stockStatus,
    specs: toSpecGroups(row.specs),
    tags: offer ? ['mega-deal', ...tags] : tags,
    rating: row.rating,
    reviewCount: row.reviewCount,
    warranty: row.warranty,
    createdAt: row.createdAt.toISOString(),
  };
  if (offer) {
    product.campaignBadgeImage = offer.badgeImage;
    product.campaignDiscountPercent = offer.discountPercent;
  }
  if (row.oldPrice !== null) product.oldPrice = row.oldPrice;
  return product;
}

/** The plan shown on product cards: the popular one, otherwise the lowest monthly. */
export function featuredPlan<T extends { isPopular?: boolean; monthly: number }>(plans: readonly T[]): T | undefined {
  return plans.find((plan) => plan.isPopular) ?? [...plans].sort((a, b) => a.monthly - b.monthly)[0];
}
