export type AccountStatus = 'ACTIVE' | 'SUSPENDED';
export type VerificationFilter =
  | 'member_verified'
  | 'member_unverified'
  | 'email_verified'
  | 'email_unverified';

export interface UserDirectoryItem {
  userId: string;
  email: string | null;
  registeredAt: string;
  emailVerified: boolean;
  memberVerified: boolean;
  fullName: string | null;
  username: string | null;
  country: string | null;
  city: string | null;
  bio: string | null;
  occupation: string | null;
  avatarUrl: string | null;
  roleSlug: string | null;
  roleName: string | null;
  accountStatus: AccountStatus;
  lastSignInAt: string | null;
  profileCompletion: number;
}

export interface AdminUserInterest {
  id: string;
  name: string;
  category: string;
  isCustom: boolean;
}

export interface AdminUserDetail extends UserDirectoryItem {
  interests: AdminUserInterest[];
  activeRestriction: { reason: string; createdAt: string; expiresAt: string | null } | null;
}

export interface UserDirectoryPage {
  items: UserDirectoryItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface RoleView {
  id: string;
  slug: string;
  displayName: string;
  description: string;
  isSystem: boolean;
  isActive: boolean;
  permissionSlugs: string[];
}

export interface PermissionView {
  id: string;
  slug: string;
  displayName: string;
  description: string;
  module: string;
}

export interface RoleHistoryItem {
  id: string;
  previousRole: string | null;
  newRole: string;
  expiresAt: string | null;
  action: string;
  performedBy: string | null;
  reason: string;
  createdAt: string;
}

export interface AuditItem {
  id: string;
  actorId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminOverviewAuditItem {
  id: string;
  action: string;
  actorId: string | null;
  targetType: string | null;
  targetId: string | null;
  createdAt: string;
}

export interface AdminOverview {
  users: {
    total: number;
    emailVerified: number;
    emailUnverified: number;
    suspended: number;
  };
  roleCounts: Record<string, number>;
  roles: { total: number; active: number; custom: number };
  permissions: { total: number; modules: number };
  restrictions: { active: number; account: number; messaging: number };
  recentAudit: AdminOverviewAuditItem[];
}

export interface ActiveRestrictionItem {
  restrictionId: string;
  userId: string;
  email: string | null;
  roleSlug: string | null;
  kind: 'ACCOUNT' | 'MESSAGING';
  reason: string;
  createdAt: string;
  expiresAt: string | null;
}

export interface UserDirectoryQuery {
  q?: string;
  role?: string;
  status?: AccountStatus;
  verification?: VerificationFilter;
  sort: 'newest' | 'oldest' | 'name_asc' | 'name_desc';
  page: number;
  limit: number;
}
