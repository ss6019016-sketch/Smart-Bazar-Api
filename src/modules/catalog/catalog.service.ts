import type {
  Banner,
  BannerLink,
  BannerPlacement,
  BrandFacet,
  Category,
  Product,
  ProductListResponse,
  ProductQuery,
  ProductSuggestion,
  SaleCampaign,
} from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';
import { adminCategories, categoryWithChildren, toPublicCategory } from '../categories/category.mapper.js';
import { activeDeal, activeDealProductOffers } from './deals.js';
import { featuredPlan, productInclude, publicProductWhere, toPublicProduct } from './product.mapper.js';

const DEFAULT_PAGE_SIZE = 12;

/** Every word must appear in the name, the brand or the category (like the shop's mock search). */
function searchWhere(search: string | undefined): Prisma.ProductWhereInput[] {
  return (search ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ({
      OR: [
        { name: { contains: word, mode: 'insensitive' } },
        { brand: { name: { contains: word, mode: 'insensitive' } } },
        { category: { slug: { contains: word, mode: 'insensitive' } } },
      ],
    }));
}

interface RankedRow {
  id: string;
  price: number;
  tags: string[];
  rating: number;
  reviewCount: number;
  stockStatus: string;
  createdAt: Date;
  brand: { name: string };
  installmentPlans: { monthly: number; isPopular: boolean }[];
}

const popularity = (p: RankedRow): number =>
  (p.tags.includes('best-seller') ? 2000 : 0) +
  (p.tags.includes('hot') ? 1000 : 0) +
  (p.stockStatus === 'out_of_stock' ? -5000 : 0) +
  p.rating * p.reviewCount;

/**
 * GET /products. Filtering happens in SQL; sorting, facets and paging run on a light projection of
 * the matching rows, then the page is loaded in full.
 */
export async function listProducts(query: ProductQuery): Promise<ProductListResponse<Product>> {
  const dealOffers = await activeDealProductOffers(prisma);
  const slugs = query.category ? await categoryWithChildren(prisma, query.category) : null;
  const tagFilter: Prisma.ProductWhereInput | null = !query.tag
    ? null
    : query.tag === 'mega-deal'
      ? { id: { in: [...dealOffers.keys()] } }
      : { tags: { has: query.tag } };

  const base = await prisma.product.findMany({
    where: {
      ...publicProductWhere,
      AND: [
        ...(slugs ? [{ category: { slug: { in: slugs } } }] : []),
        ...searchWhere(query.search),
        ...(tagFilter ? [tagFilter] : []),
        ...(query.inStock ? [{ stockStatus: { not: 'out_of_stock' as const } }] : []),
      ],
    },
    select: {
      id: true,
      price: true,
      tags: true,
      rating: true,
      reviewCount: true,
      stockStatus: true,
      createdAt: true,
      brand: { select: { name: true } },
      installmentPlans: { select: { monthly: true, isPopular: true }, orderBy: { position: 'asc' } },
    },
  });

  const priceFiltered = base.filter(
    (p) =>
      (query.minPrice === undefined || p.price >= query.minPrice) &&
      (query.maxPrice === undefined || p.price <= query.maxPrice),
  );
  const brandCounts = new Map<string, number>();
  for (const product of priceFiltered) {
    brandCounts.set(product.brand.name, (brandCounts.get(product.brand.name) ?? 0) + 1);
  }
  const brands: BrandFacet[] = [...brandCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const selected = new Set(query.brands ?? []);
  const monthly = (p: RankedRow) => featuredPlan(p.installmentPlans)?.monthly ?? 0;
  const sorters: Record<NonNullable<ProductQuery['sort']>, (a: RankedRow, b: RankedRow) => number> = {
    popular: (a, b) => popularity(b) - popularity(a),
    newest: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    'price-asc': (a, b) => a.price - b.price,
    'price-desc': (a, b) => b.price - a.price,
    'monthly-asc': (a, b) => monthly(a) - monthly(b),
  };
  const filtered = priceFiltered
    .filter((p) => selected.size === 0 || selected.has(p.brand.name))
    .sort(sorters[query.sort ?? 'popular']);

  const pageSize = Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(Math.max(1, query.page ?? 1), totalPages);
  const ids = filtered.slice((page - 1) * pageSize, page * pageSize).map((p) => p.id);
  const rows = await prisma.product.findMany({ where: { id: { in: ids } }, include: productInclude });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const prices = base.map((p) => p.price);

  return {
    items: ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [toPublicProduct(row, dealOffers)] : [];
    }),
    total: filtered.length,
    page,
    pageSize,
    totalPages,
    facets: {
      brands,
      priceRange: { min: prices.length ? Math.min(...prices) : 0, max: prices.length ? Math.max(...prices) : 0 },
    },
  };
}

export async function productBySlug(slug: string): Promise<Product> {
  const [row, dealOffers] = await Promise.all([
    prisma.product.findFirst({ where: { ...publicProductWhere, slug }, include: productInclude }),
    activeDealProductOffers(prisma),
  ]);
  return row ? toPublicProduct(row, dealOffers) : fail(404, 'Product not found');
}

/** Same category, ranked by same brand first, then by closest price. */
export async function relatedProducts(slug: string, limit: number): Promise<Product[]> {
  const product = await prisma.product.findFirst({
    where: { ...publicProductWhere, slug },
    select: { id: true, categoryId: true, price: true, brand: { select: { name: true } } },
  });
  if (!product) return [];
  const [rows, dealOffers] = await Promise.all([
    prisma.product.findMany({
      where: { ...publicProductWhere, categoryId: product.categoryId, id: { not: product.id } },
      include: productInclude,
    }),
    activeDealProductOffers(prisma),
  ]);
  const score = (p: (typeof rows)[number]) =>
    (p.brand.name === product.brand.name ? 2 : 0) - Math.abs(p.price - product.price) / Math.max(product.price, 1);
  return rows
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit)
    .map((row) => toPublicProduct(row, dealOffers));
}

export async function suggestions(term: string, limit: number): Promise<ProductSuggestion[]> {
  const result = await listProducts({ search: term, pageSize: limit });
  return result.items.map((product) => {
    const plan = featuredPlan(product.installmentPlans);
    return {
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      categorySlug: product.categorySlug,
      image: product.images[0] ?? { src: 'assets/images/products/placeholder.svg', alt: product.name },
      monthly: plan?.monthly ?? 0,
      tenureMonths: plan?.tenureMonths ?? 0,
    };
  });
}

export async function categories(): Promise<Category[]> {
  return (await adminCategories(prisma)).filter((c) => c.isActive).map(toPublicCategory);
}

export async function categoryBySlug(slug: string): Promise<Category> {
  const category = (await adminCategories(prisma)).find((c) => c.slug === slug && c.isActive);
  return category ? toPublicCategory(category) : fail(404, 'Category not found');
}

/** Active banners of a placement inside their schedule, in display order. */
export async function banners(placement: BannerPlacement): Promise<Banner[]> {
  const now = new Date();
  const rows = await prisma.banner.findMany({
    where: {
      placement,
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    },
    orderBy: { sortOrder: 'asc' },
  });
  return rows.map((b) => {
    const banner: Banner = {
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
    };
    if (b.categorySlug) banner.categorySlug = b.categorySlug;
    if (b.imageMobile) banner.imageMobile = b.imageMobile;
    return banner;
  });
}

export const DEAL_LINK: BannerLink = { commands: ['/shop'], queryParams: { tag: 'mega-deal' } };

/** GET /campaigns/active: the running sale, or null. */
export async function activeSale(): Promise<SaleCampaign | null> {
  const deal = await activeDeal(prisma);
  if (!deal) return null;
  return {
    id: deal.id,
    title: deal.title,
    subtitle: deal.subtitle,
    endsAt: deal.endsAt.toISOString(),
    link: DEAL_LINK,
    discountPercent: deal.discountPercent,
    bannerImage: deal.bannerImage,
    badgeImage: deal.badgeImage,
  };
}
