import { type AdminProduct, type StockStatus } from './product.model.js';
import { type Customer, type CustomerSummary, type CustomerTag } from './customer.model.js';
import { type InstallmentStatus } from './finance.model.js';
import { type OrderSource, type OrderStatus } from './order.model.js';
import { type ActivityAction, type ActivityEntry, type NotificationType } from './system.model.js';

export type SortDir = 'asc' | 'desc';

export interface Sort {
  field: string;
  dir: SortDir;
}

/** Common query of every paginated admin list endpoint (`?page=&pageSize=&sort=field:dir&search=`). */
export interface PageQuery {
  page: number;
  pageSize: number;
  sort?: Sort;
  search?: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Inclusive date range, YYYY-MM-DD. */
export interface DateRange {
  from: string;
  to: string;
}

export interface OrderListQuery extends PageQuery {
  status?: OrderStatus;
  city?: string;
  category?: string;
  tenure?: number;
  from?: string;
  to?: string;
  /** Staff id, or "unassigned". */
  assignedTo?: string;
  source?: OrderSource;
  customerId?: string;
}

export type OrderStatusCounts = Record<OrderStatus | 'ALL', number>;

/** Body of POST /admin/orders/bulk/status and /bulk/assign. */
export interface BulkResult {
  updated: number;
  failed: { orderNumber: string; reason: string }[];
}

export interface InstallmentListQuery extends PageQuery {
  /** DUE_TODAY and THIS_WEEK are date windows; the rest match the status. */
  view?: 'DUE_TODAY' | 'THIS_WEEK' | InstallmentStatus;
  assignedTo?: string;
  customerId?: string;
}

/** Answer of GET /admin/customers/lookup?phone=&cnic= (warnings on the new-order form). */
export interface CustomerLookup {
  customer: CustomerSummary | null;
  /** Other customers with the same phone or CNIC. */
  matches: Customer[];
}

export interface CustomerListQuery extends PageQuery {
  tag?: CustomerTag;
  city?: string;
}

export interface ProductListQuery extends PageQuery {
  category?: string;
  brand?: string;
  stock?: StockStatus;
  active?: boolean;
}

/** Body of POST /admin/products/bulk */
export interface ProductBulkRequest {
  ids: string[];
  action: 'activate' | 'deactivate' | 'delete' | 'category';
  categorySlug?: string;
}

/** One CSV row of POST /admin/products/import (matched on SKU: existing products are updated). */
export interface ProductImportRow {
  sku: string;
  name: string;
  brand: string;
  categorySlug: string;
  price: number;
  advance: number;
  stockQuantity: number;
  isActive: boolean;
}

/** Response of POST /admin/products/import */
export interface ImportResult {
  created: number;
  updated: number;
  errors: string[];
}

export interface MovementListQuery extends PageQuery {
  productId?: string;
  from?: string;
  to?: string;
}

export interface ActivityListQuery extends PageQuery {
  userId?: string;
  action?: ActivityAction;
  from?: string;
  to?: string;
}

export interface NotificationListQuery extends PageQuery {
  unreadOnly?: boolean;
  type?: NotificationType;
}

// ---------------------------------------------------------------- Dashboard

export interface Kpi {
  key: string;
  label: string;
  value: number;
  format: 'number' | 'money';
  /** Percent change vs the previous period of the same length; null when not comparable. */
  trend: number | null;
  /** Whether a rising value is good (green) or bad (red). */
  goodWhenUp: boolean;
  hint: string;
  link: string;
}

export interface ChartSeries {
  label: string;
  data: number[];
}

export interface ChartData {
  labels: string[];
  series: ChartSeries[];
}

export interface DashboardWidgetOrder {
  orderNumber: string;
  customerName: string;
  phone: string;
  city: string;
  total: number;
  status: OrderStatus;
  createdAt: string;
  productName: string;
}

export interface DashboardData {
  range: DateRange;
  kpis: Kpi[];
  ordersOverTime: ChartData;
  revenueByCategory: ChartData;
  statusFunnel: ChartData;
  topProducts: ChartData;
  tenureDistribution: ChartData;
  cityOrders: ChartData;
  recentOrders: DashboardWidgetOrder[];
  needsVerification: DashboardWidgetOrder[];
  overdue: {
    installmentId: string;
    orderNumber: string;
    customerName: string;
    phone: string;
    amount: number;
    daysLate: number;
  }[];
  lowStock: Pick<AdminProduct, 'id' | 'name' | 'sku' | 'stockQuantity' | 'lowStockThreshold' | 'stockStatus'>[];
  activity: ActivityEntry[];
}

// ---------------------------------------------------------------- Reports

export const REPORT_TYPES = [
  'sales',
  'order-status',
  'collections',
  'recovery',
  'products',
  'cities',
  'officers',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_LABELS: Record<ReportType, string> = {
  sales: 'Sales report',
  'order-status': 'Orders by status',
  collections: 'Installment collection',
  recovery: 'Overdue & recovery',
  products: 'Product performance',
  cities: 'City report',
  officers: 'Officer performance',
};

export interface ReportColumn {
  key: string;
  label: string;
  format: 'text' | 'number' | 'money' | 'percent' | 'date';
}

export interface Report {
  type: ReportType;
  title: string;
  range: DateRange;
  summary: { label: string; value: number; format: ReportColumn['format'] }[];
  /** money = values are rupees (axis and tooltips show Rs). */
  chart: ChartData & { kind: 'line' | 'bar' | 'hbar'; money: boolean };
  columns: ReportColumn[];
  rows: Record<string, string | number>[];
}

// ---------------------------------------------------------------- Global search

export interface SearchHit {
  kind: 'order' | 'customer' | 'product';
  title: string;
  subtitle: string;
  link: string;
}
