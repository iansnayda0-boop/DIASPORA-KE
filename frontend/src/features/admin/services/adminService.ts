import { apiRequest } from '../../../services/api';
import type {
  ActiveRestrictionItem,
  AdminOverview,
  AdminUserDetail,
  AuditItem,
  DirectoryQuery,
  PermissionView,
  RoleHistoryItem,
  RoleView,
  UserDirectoryPage,
} from '../types';

export function getOverview(): Promise<AdminOverview> {
  return apiRequest('/admin/overview', { auth: true });
}

export function listRestrictions(): Promise<ActiveRestrictionItem[]> {
  return apiRequest('/admin/restrictions', { auth: true });
}

export function listUsers(query: DirectoryQuery): Promise<UserDirectoryPage> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.role) params.set('role', query.role);
  if (query.status) params.set('status', query.status);
  if (query.verification) params.set('verification', query.verification);
  params.set('sort', query.sort);
  params.set('page', String(query.page));
  params.set('limit', String(query.limit));
  return apiRequest(`/admin/users?${params.toString()}`, { auth: true });
}

export function getUserDetail(userId: string): Promise<AdminUserDetail> {
  return apiRequest(`/admin/users/${encodeURIComponent(userId)}`, { auth: true });
}

export function deactivateUser(userId: string, reason: string): Promise<unknown> {
  return apiRequest(`/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    body: { reason },
    auth: true,
  });
}

export function listRoles(): Promise<{ roles: RoleView[]; permissions: PermissionView[] }> {
  return apiRequest('/admin/roles', { auth: true });
}

export function getRoleHistory(userId: string): Promise<RoleHistoryItem[]> {
  return apiRequest(`/admin/users/${encodeURIComponent(userId)}/role-history`, { auth: true });
}

export function assignRole(
  userId: string,
  roleSlug: string,
  reason: string,
  expiresAt?: string,
): Promise<unknown> {
  return apiRequest(`/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'POST',
    body: { roleSlug, reason, ...(expiresAt ? { expiresAt } : {}) },
    auth: true,
  });
}

export function setAccountStatus(
  userId: string,
  status: 'ACTIVE' | 'SUSPENDED',
  reason?: string,
): Promise<unknown> {
  return apiRequest(`/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: { status, ...(reason ? { reason } : {}) },
    auth: true,
  });
}

export function updateProfile(
  userId: string,
  input: {
    fullName: string | null;
    username: string | null;
    country: string | null;
    city: string | null;
    bio: string | null;
    occupation: string | null;
  },
): Promise<unknown> {
  return apiRequest(`/admin/users/${encodeURIComponent(userId)}/profile`, {
    method: 'PATCH',
    body: input,
    auth: true,
  });
}

export function createRole(input: {
  slug: string;
  displayName: string;
  description: string;
}): Promise<unknown> {
  return apiRequest('/admin/roles', { method: 'POST', body: input, auth: true });
}

export function updateRole(
  slug: string,
  input: { displayName: string; description: string; isActive: boolean },
): Promise<unknown> {
  return apiRequest(`/admin/roles/${encodeURIComponent(slug)}`, {
    method: 'PATCH',
    body: input,
    auth: true,
  });
}

export function deleteRole(slug: string): Promise<unknown> {
  return apiRequest(`/admin/roles/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    auth: true,
  });
}

export function setRolePermissions(slug: string, permissionSlugs: string[]): Promise<unknown> {
  return apiRequest(`/admin/roles/${encodeURIComponent(slug)}/permissions`, {
    method: 'PUT',
    body: { permissionSlugs },
    auth: true,
  });
}

export function savePermission(input: {
  slug: string;
  displayName: string;
  description: string;
  module: string;
}): Promise<unknown> {
  return apiRequest('/admin/permissions', { method: 'POST', body: input, auth: true });
}

export function listAudit(page: number, limit = 50): Promise<AuditItem[]> {
  return apiRequest(`/admin/audit?page=${page}&limit=${limit}`, { auth: true });
}

export interface AdminEventCategory {
  slug: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  eventCount: number;
}

export function listEventCategories(): Promise<{ categories: AdminEventCategory[] }> {
  return apiRequest('/admin/event-categories', { auth: true });
}

export function saveEventCategory(
  slug: string,
  input: { name: string; sortOrder?: number; isActive?: boolean },
  creating: boolean,
): Promise<AdminEventCategory> {
  return creating
    ? apiRequest('/admin/event-categories', {
        method: 'POST',
        body: { slug, ...input },
        auth: true,
      })
    : apiRequest(`/admin/event-categories/${encodeURIComponent(slug)}`, {
        method: 'PATCH',
        body: input,
        auth: true,
      });
}
