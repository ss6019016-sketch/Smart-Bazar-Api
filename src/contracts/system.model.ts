import type { Permission } from './staff.model.js';

// ---------------------------------------------------------------- Notifications

export const NOTIFICATION_TYPES = [
  'NEW_ORDER',
  'ORDER_STATUS',
  'VERIFICATION_DUE',
  'OVERDUE',
  'LOW_STOCK',
  'BLACKLIST',
  'PAYMENT',
  'SECURITY',
  'CONTACT_MESSAGE',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  NEW_ORDER: 'New order',
  ORDER_STATUS: 'Order status',
  VERIFICATION_DUE: 'Verification due',
  OVERDUE: 'Overdue installment',
  LOW_STOCK: 'Low stock',
  BLACKLIST: 'Blacklist warning',
  PAYMENT: 'Payment',
  SECURITY: 'Security',
  CONTACT_MESSAGE: 'Contact message',
};

/**
 * Who sees each kind of notification: staff whose role has the permission. Keeps finance, recovery and
 * security alerts away from roles that have no business with them.
 */
export const NOTIFICATION_PERMISSIONS: Record<NotificationType, Permission> = {
  NEW_ORDER: 'orders.view',
  ORDER_STATUS: 'orders.view',
  VERIFICATION_DUE: 'orders.verify',
  OVERDUE: 'recovery.manage',
  LOW_STOCK: 'inventory.manage',
  BLACKLIST: 'orders.verify',
  PAYMENT: 'installments.view',
  SECURITY: 'staff.manage',
  CONTACT_MESSAGE: 'content.manage',
};

// ---------------------------------------------------------------- Contact inbox

export const CONTACT_STATUSES = ['NEW', 'REPLIED', 'CLOSED'] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export const CONTACT_STATUS_LABELS: Record<ContactStatus, string> = {
  NEW: 'New',
  REPLIED: 'Replied',
  CLOSED: 'Closed',
};

/** A message from the website contact form, as the admin inbox shows it. */
export interface AdminContactMessage {
  id: string;
  ticketId: string;
  name: string;
  phone: string;
  email: string;
  subject: string;
  message: string;
  status: ContactStatus;
  internalNote: string;
  handledByName: string;
  createdAt: string;
  updatedAt: string;
}

/** Query of GET /admin/contact-messages. */
export interface ContactMessageListQuery {
  page?: number;
  pageSize?: number;
  status?: ContactStatus;
  search?: string;
}

/** Body of PATCH /admin/contact-messages/:id. */
export interface ContactMessageUpdate {
  status: ContactStatus;
  internalNote: string;
}

export interface AdminNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  /** Admin route to open, e.g. /admin/orders/SB-261215-4821 */
  link: string;
  createdAt: string;
  read: boolean;
}

// ---------------------------------------------------------------- Activity log

export const ACTIVITY_ACTIONS = [
  'LOGIN',
  'LOGOUT',
  'ORDER_CREATED',
  'ORDER_STATUS',
  'ORDER_ASSIGNED',
  'ORDER_UPDATED',
  'PAYMENT_RECORDED',
  'PRODUCT_CREATED',
  'PRODUCT_UPDATED',
  'PRICE_CHANGED',
  'PRODUCT_DELETED',
  'STOCK_ADJUSTED',
  'CATALOG_UPDATED',
  'CUSTOMER_UPDATED',
  'SETTINGS_UPDATED',
  'CONTENT_UPDATED',
  'STAFF_UPDATED',
  'DEMO_RESET',
  'LOGIN_LOCKED',
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const ACTIVITY_ACTION_LABELS: Record<ActivityAction, string> = {
  LOGIN: 'Logged in',
  LOGOUT: 'Logged out',
  ORDER_CREATED: 'Order created',
  ORDER_STATUS: 'Order status changed',
  ORDER_ASSIGNED: 'Order assigned',
  ORDER_UPDATED: 'Order updated',
  PAYMENT_RECORDED: 'Payment recorded',
  PRODUCT_CREATED: 'Product created',
  PRODUCT_UPDATED: 'Product updated',
  PRICE_CHANGED: 'Price changed',
  PRODUCT_DELETED: 'Product deleted',
  STOCK_ADJUSTED: 'Stock adjusted',
  CATALOG_UPDATED: 'Catalog updated',
  CUSTOMER_UPDATED: 'Customer updated',
  SETTINGS_UPDATED: 'Settings updated',
  CONTENT_UPDATED: 'Content updated',
  STAFF_UPDATED: 'Staff updated',
  DEMO_RESET: 'Demo data reset',
  LOGIN_LOCKED: 'Account locked',
};

export interface ActivityEntry {
  id: string;
  at: string;
  userId: string;
  userName: string;
  action: ActivityAction;
  /** e.g. "order", "product" */
  entity: string;
  entityId: string;
  summary: string;
}

// ---------------------------------------------------------------- Site settings

export const WHATSAPP_TEMPLATE_KEYS = [
  'ORDER_RECEIVED',
  'VERIFICATION_CALL',
  'APPROVED',
  'DISPATCHED',
  'DELIVERED',
  'PAYMENT_REMINDER',
] as const;
export type WhatsappTemplateKey = (typeof WHATSAPP_TEMPLATE_KEYS)[number];

export const WHATSAPP_TEMPLATE_LABELS: Record<WhatsappTemplateKey, string> = {
  ORDER_RECEIVED: 'Order received',
  VERIFICATION_CALL: 'Verification call',
  APPROVED: 'Approved',
  DISPATCHED: 'Dispatched',
  DELIVERED: 'Delivered',
  PAYMENT_REMINDER: 'Payment reminder',
};

export interface DeliveryCity {
  name: string;
  /** Delivery charge in Rs (0 = free). */
  charge: number;
}

export interface LateFeeRule {
  enabled: boolean;
  type: 'FIXED' | 'PERCENT';
  /** Rs for FIXED, percent of the installment for PERCENT. */
  value: number;
  /** Days after the due date before a late fee applies. */
  graceDays: number;
  /** Highest late fee on one installment in Rs (0 = no cap). Matters most for PERCENT fees. */
  maxAmount: number;
  /** Late fees are given to charity (said on the terms page and on receipts). */
  charity: boolean;
}

export interface SiteSettings {
  storeName: string;
  tagline: string;
  /** Empty = built-in SVG logo. */
  logoUrl: string;
  /** Empty = built-in favicon. */
  faviconUrl: string;
  phoneDisplay: string;
  phoneSecondary: string;
  /** International format without "+" or spaces, as wa.me expects. */
  whatsappNumber: string;
  email: string;
  address: string;
  hours: string;
  social: { facebook: string; instagram: string; tiktok: string; youtube: string };
  announcement: { enabled: boolean; text: string };
  /** Show product star ratings and review counts in the shop. Off until there are real reviews. */
  showRatings: boolean;
  deliveryCities: DeliveryCity[];
  defaultTenures: number[];
  /** Suggested minimum advance as a percent of the cash price. */
  defaultAdvancePercent: number;
  /** Markup used by the plan auto-calculator: base % + % per month. */
  markup: { basePercent: number; perMonthPercent: number };
  lateFee: LateFeeRule;
  seo: { title: string; description: string };
  whatsappTemplates: Record<WhatsappTemplateKey, string>;
}

// ---------------------------------------------------------------- Content pages

export interface InfoSection {
  heading: string;
  paragraphs?: string[];
  list?: string[];
}

export interface InfoPageContent {
  title: string;
  intro: string;
  updated: string;
  sections: InfoSection[];
}

export const INFO_PAGE_KEYS = [
  'verification-process',
  'delivery-policy',
  'terms-and-conditions',
  'refund-policy',
  'privacy-policy',
] as const;
export type InfoPageKey = (typeof INFO_PAGE_KEYS)[number];

export interface FaqItem {
  q: string;
  a: string;
}

export interface FaqGroup {
  title: string;
  items: FaqItem[];
}

export interface AboutContent {
  intro: string;
  story: string[];
  stats: { value: string; label: string }[];
}

export interface PagesContent {
  about: AboutContent;
  faqs: FaqGroup[];
  info: Record<InfoPageKey, InfoPageContent>;
}

/** Keys accepted by PUT /admin/content/:key */
export type ContentKey = 'about' | 'faqs' | InfoPageKey;
