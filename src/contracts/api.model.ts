export type ProductSort = 'popular' | 'newest' | 'price-asc' | 'price-desc' | 'monthly-asc';

/** Query accepted by GET /products. All fields optional. */
export interface ProductQuery {
  category?: string;
  brands?: string[];
  minPrice?: number;
  maxPrice?: number;
  search?: string;
  inStock?: boolean;
  tag?: string;
  sort?: ProductSort;
  page?: number;
  pageSize?: number;
}

export interface BrandFacet {
  name: string;
  count: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** GET /products returns the page plus facets used by the shop filters. */
export interface ProductListResponse<T> extends PaginatedResponse<T> {
  facets: {
    brands: BrandFacet[];
    priceRange: { min: number; max: number };
  };
}

/** Normalised error produced by the HTTP error interceptor (and mock layer). */
export interface ApiError {
  status: number;
  message: string;
  details?: unknown;
}

export interface ContactMessage {
  name: string;
  phone: string;
  email?: string;
  subject: string;
  message: string;
}
