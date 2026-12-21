export const ROLES = ['SUPER_ADMIN', 'MANAGER', 'VERIFICATION_OFFICER', 'SALES_STAFF', 'RECOVERY_OFFICER'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin',
  MANAGER: 'Manager',
  VERIFICATION_OFFICER: 'Verification Officer',
  SALES_STAFF: 'Sales / Inventory Staff',
  RECOVERY_OFFICER: 'Recovery Officer',
};

export const PERMISSIONS = [
  'dashboard.view',
  'orders.view',
  'orders.create',
  'orders.edit',
  'orders.verify',
  'orders.export',
  'installments.view',
  'payments.record',
  'payments.refund',
  'recovery.manage',
  'finance.view',
  'customers.view',
  'customers.edit',
  'products.view',
  'products.edit',
  'products.delete',
  'catalog.manage',
  'inventory.manage',
  'reports.view',
  'content.manage',
  'settings.manage',
  'staff.manage',
  'activity.view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
  'dashboard.view': 'View dashboard',
  'orders.view': 'View orders',
  'orders.create': 'Create manual orders',
  'orders.edit': 'Dispatch, deliver, cancel, assign, notes',
  'orders.verify': 'Verify, approve and reject orders',
  'orders.export': 'Export orders',
  'installments.view': 'View installments',
  'payments.record': 'Record payments',
  'payments.refund': 'Record refunds (returned or cancelled orders)',
  'recovery.manage': 'Recovery follow-ups',
  'finance.view': 'Finance dashboard',
  'customers.view': 'View customers',
  'customers.edit': 'Edit, tag and merge customers',
  'products.view': 'View products',
  'products.edit': 'Create and edit products',
  'products.delete': 'Delete products',
  'catalog.manage': 'Categories, brands, deals and banners',
  'inventory.manage': 'Stock adjustments',
  'reports.view': 'Reports',
  'content.manage': 'Content pages',
  'settings.manage': 'Site settings',
  'staff.manage': 'Staff and roles',
  'activity.view': 'Activity log',
};

const ALL = [...PERMISSIONS];

/** The single source of truth for what each role can do (the backend must enforce the same map). */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: ALL,
  MANAGER: ALL.filter((p) => p !== 'staff.manage' && p !== 'settings.manage'),
  VERIFICATION_OFFICER: ['dashboard.view', 'orders.view', 'orders.verify', 'customers.view'],
  SALES_STAFF: [
    'dashboard.view',
    'orders.view',
    'orders.create',
    'orders.edit',
    'customers.view',
    'products.view',
    'products.edit',
    'catalog.manage',
    'inventory.manage',
  ],
  RECOVERY_OFFICER: [
    'dashboard.view',
    'orders.view',
    'installments.view',
    'payments.record',
    'recovery.manage',
    'customers.view',
  ],
};

export function roleCan(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  isActive: boolean;
  /** Image path / URL, or empty for initials. */
  avatar: string;
  lastLoginAt: string | null;
  createdAt: string;
  /** Orders currently assigned (computed). */
  assignedOrders: number;
}

/** Minimal staff entry for "assign to" pickers (GET /admin/staff/options, any signed-in user). */
export interface StaffOption {
  id: string;
  name: string;
  role: Role;
}

/** Body of POST /admin/staff */
export interface StaffCreateRequest {
  name: string;
  email: string;
  phone: string;
  role: Role;
  password: string;
}

/** Body of PATCH /admin/staff/:id */
export type StaffUpdateRequest = Pick<StaffUser, 'name' | 'email' | 'phone' | 'role' | 'isActive'>;

/** Body of POST /auth/login */
export interface LoginRequest {
  email: string;
  password: string;
  remember: boolean;
}

/** Response of POST /auth/login */
export interface AuthSession {
  accessToken: string;
  /** ISO date-time when the token expires. */
  expiresAt: string;
  user: StaffUser;
}

/** Body of PATCH /auth/me */
export type ProfileUpdate = Pick<StaffUser, 'name' | 'phone' | 'avatar'>;

/** Body of POST /auth/change-password */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}
