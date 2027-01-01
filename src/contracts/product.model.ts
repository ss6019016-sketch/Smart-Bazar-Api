import { type InstallmentPlan } from './installment.model.js';

export const STOCK_STATUSES = ['in_stock', 'low_stock', 'out_of_stock'] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

/** Stock badge for a quantity: 0 = out of stock, at or below the threshold = low stock. */
export function stockStatusFor(quantity: number, threshold: number): StockStatus {
  if (quantity <= 0) {
    return 'out_of_stock';
  }
  return quantity <= threshold ? 'low_stock' : 'in_stock';
}

export const PRODUCT_TAGS = ['mega-deal', 'new', 'hot', 'best-seller'] as const;
export type ProductTag = (typeof PRODUCT_TAGS)[number];

export const PRODUCT_TAG_LABELS: Record<ProductTag, string> = {
  'mega-deal': 'MEGA DEAL',
  new: 'NEW',
  hot: 'HOT',
  'best-seller': 'BEST SELLER',
};

export interface ProductImage {
  /** Path relative to the site root, an absolute CDN URL, or `sb-media/<id>` for mock uploads. */
  src: string;
  alt: string;
}

export interface SpecItem {
  label: string;
  value: string;
}

export interface SpecGroup {
  group: string;
  items: SpecItem[];
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  brand: string;
  categorySlug: string;
  shortDescription: string;
  description: string;
  highlights: string[];
  images: ProductImage[];
  /** Cash price (Rs). */
  price: number;
  /** Price before discount (Rs), when on sale. */
  oldPrice?: number;
  installmentPlans: InstallmentPlan[];
  stockStatus: StockStatus;
  specs: SpecGroup[];
  tags: ProductTag[];
  /** Active campaign logo for this product; empty when its campaign has no uploaded logo. */
  campaignBadgeImage?: string;
  /** Campaign's configured promotional label; does not alter product or installment prices. */
  campaignDiscountPercent?: number;
  rating: number;
  reviewCount: number;
  warranty: string;
  /** ISO date; used for "Newest" sorting. */
  createdAt: string;
}

export interface ProductSeo {
  title: string;
  description: string;
}

/** Product as managed in the admin panel (public endpoints return the `Product` subset). */
export interface AdminProduct extends Product {
  sku: string;
  /** Units on the shelf. */
  stockQuantity: number;
  /** Units held for approved orders not dispatched yet (available = stockQuantity - reservedQuantity). */
  reservedQuantity: number;
  lowStockThreshold: number;
  /** Hidden products are not returned by public endpoints. */
  isActive: boolean;
  seo: ProductSeo;
  updatedAt: string;
}

/** Body of POST /admin/products and PUT /admin/products/:id. Derived fields are computed by the server. */
export type ProductInput = Omit<
  AdminProduct,
  | 'id'
  | 'stockStatus'
  | 'createdAt'
  | 'updatedAt'
  | 'rating'
  | 'reviewCount'
  | 'reservedQuantity'
  | 'campaignBadgeImage'
  | 'campaignDiscountPercent'
>;

/** Lightweight shape used by the live search dropdown. */
export interface ProductSuggestion {
  slug: string;
  name: string;
  brand: string;
  categorySlug: string;
  image: ProductImage;
  monthly: number;
  tenureMonths: number;
}

export const STOCK_MOVEMENT_REASONS = ['PURCHASE', 'SALE', 'RETURN', 'DAMAGE', 'CORRECTION', 'OPENING'] as const;
export type StockMovementReason = (typeof STOCK_MOVEMENT_REASONS)[number];

export const STOCK_MOVEMENT_REASON_LABELS: Record<StockMovementReason, string> = {
  PURCHASE: 'Purchase / stock in',
  SALE: 'Sale (dispatched)',
  RETURN: 'Customer return',
  DAMAGE: 'Damaged / lost',
  CORRECTION: 'Stock count correction',
  OPENING: 'Opening stock',
};

/** One stock in / out entry (GET /admin/inventory/movements). */
export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  /** Signed change: positive = stock in, negative = stock out. */
  quantity: number;
  balanceAfter: number;
  reason: StockMovementReason;
  note: string;
  orderNumber?: string;
  at: string;
  byName: string;
}

/** Body of POST /admin/inventory/adjustments. */
export interface StockAdjustmentRequest {
  productId: string;
  direction: 'IN' | 'OUT';
  quantity: number;
  reason: StockMovementReason;
  note: string;
}
