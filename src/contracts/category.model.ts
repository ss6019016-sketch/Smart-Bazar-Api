export interface Category {
  id: string;
  slug: string;
  name: string;
  /** Short label for compact navigation ("LED TVs"). */
  shortName: string;
  description: string;
  /** Square illustration for the "Top Categories" grid. */
  image: string;
  /** Brands shown in the mega menu for this category. */
  featuredBrands: string[];
  productCount: number;
  /** Lowest and highest cash price in the category (Rs). */
  priceRange: { min: number; max: number };
  isHot?: boolean;
  /** Ordering on home page / menus (ascending). */
  sortOrder: number;
  /** Parent category id for nested categories; null for top-level. */
  parentId?: string | null;
  /** Show this category as a section on the home page. */
  showOnHome?: boolean;
}

/** Category as managed in the admin panel. */
export interface AdminCategory extends Category {
  parentId: string | null;
  showOnHome: boolean;
  isActive: boolean;
}

/** Body of POST /admin/categories and PUT /admin/categories/:id. Counts are computed by the server. */
export type CategoryInput = Omit<AdminCategory, 'id' | 'productCount' | 'priceRange'>;

export interface Brand {
  id: string;
  name: string;
  slug: string;
  /** Logo image path or URL (optional). */
  logo: string;
  isActive: boolean;
  /** Number of products using this brand (computed). */
  productCount: number;
}

export type BrandInput = Omit<Brand, 'id' | 'productCount'>;
