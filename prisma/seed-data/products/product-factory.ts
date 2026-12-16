import { type Product, type ProductTag, type SpecGroup, type StockStatus } from '../../../src/contracts/index.js';
import { buildInstallmentPlans } from '../../../src/utils/installment.js';
import { slugify } from '../../../src/utils/text.js';

/** Compact description of a product; everything else is derived. */
export interface ProductSeed {
  name: string;
  brand: string;
  price: number;
  oldPrice?: number;
  /** Minimum advance (Rs). 0 = "No Advance". */
  advance: number;
  summary: string;
  highlights: string[];
  /** { 'Group name': { 'Label': 'Value' } } */
  specs: Record<string, Record<string, string>>;
  stock?: StockStatus;
  tags?: ProductTag[];
  rating?: number;
  reviews?: number;
  warranty?: string;
}

export interface CategoryProductConfig {
  categorySlug: string;
  idPrefix: string;
  /** Captions for the three gallery images, e.g. ['front view', 'back view', 'side view']. */
  views: [string, string, string];
  defaultWarranty: string;
}

/** Fixed reference date keeps mock data deterministic between reloads. */
const CATALOG_DATE = Date.UTC(2026, 11, 1);
const DAY_MS = 86_400_000;

const toSpecGroups = (specs: ProductSeed['specs']): SpecGroup[] =>
  Object.entries(specs).map(([group, items]) => ({
    group,
    items: Object.entries(items).map(([label, value]) => ({ label, value })),
  }));

export function createProducts(config: CategoryProductConfig, seeds: ProductSeed[]): Product[] {
  return seeds.map((seed, index) => {
    const slug = slugify(seed.name);
    const warranty = seed.warranty ?? config.defaultWarranty;
    const base = `assets/images/products/${config.categorySlug}/${slug}`;

    return {
      id: `${config.idPrefix}-${String(index + 1).padStart(3, '0')}`,
      slug,
      name: seed.name,
      brand: seed.brand,
      categorySlug: config.categorySlug,
      shortDescription: seed.summary,
      description:
        `Buy the ${seed.name} on easy monthly installments from Smart Bazar. ${seed.summary} ` +
        `Every unit is 100% original with ${warranty.toLowerCase()}, and it is delivered free to your ` +
        `doorstep after a quick verification call. No bank account, credit card or documentation charges required.`,
      highlights: seed.highlights,
      images: config.views.map((view, viewIndex) => ({
        src: `${base}-${viewIndex + 1}.svg`,
        alt: `${seed.name}, ${view}`,
      })),
      price: seed.price,
      oldPrice: seed.oldPrice,
      installmentPlans: buildInstallmentPlans(seed.price, seed.advance),
      stockStatus: seed.stock ?? 'in_stock',
      specs: toSpecGroups(seed.specs),
      tags: seed.tags ?? [],
      rating: seed.rating ?? 4.5,
      reviewCount: seed.reviews ?? 24 + ((index * 37) % 180),
      warranty,
      createdAt: new Date(CATALOG_DATE - index * 9 * DAY_MS).toISOString(),
    };
  });
}
