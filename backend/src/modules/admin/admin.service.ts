import { createUserClient, getAdminClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import { triggerAccountStatusChanged } from '../notifications/services/notificationTriggers.service.js';
import type {
  AccountStatus,
  ActiveRestrictionItem,
  AdminOverview,
  AdminOverviewAuditItem,
  AdminUserDetail,
  AdminUserInterest,
  AuditItem,
  PermissionView,
  RoleHistoryItem,
  RoleView,
  UserDirectoryItem,
  UserDirectoryPage,
  UserDirectoryQuery,
} from './admin.types.js';
import type {
  AccountStatusInput,
  AssignRoleInput,
  ReorderCommunityCategoriesInput,
  SaveCommunityCategoryInput,
  SaveCommunitySubcategoryInput,
  SavePermissionInput,
  SaveRoleInput,
  SetRolePermissionsInput,
  UpdateRoleInput,
} from './admin.validation.js';

const databaseNotReady = 'Role management is not ready. Apply migration 0028 first.';
const databaseFailure = AppError.badRequest('ROLE_MANAGEMENT_FAILED', 'The role-management request could not be completed');

function throwDatabaseError(error: { code?: string; message?: string; details?: string | null }): never {
  throw mapPhaseError(error, databaseNotReady, databaseFailure);
}


async function signAvatarPaths(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  const signedUrls = new Map<string, string>();
  if (unique.length === 0) return signedUrls;

  const { data: signedRows, error: signingError } = await getAdminClient()
    .storage.from('profile-avatars').createSignedUrls(unique, 60 * 60);
  if (signingError || !signedRows) {
    console.error('[admin] could not sign profile avatars', {
      code: signingError?.name,
      message: signingError?.message,
    });
    throw new AppError(503, 'AVATAR_SIGNING_FAILED', 'User profile images could not be loaded');
  }
  for (const signedRow of signedRows) {
    if (signedRow.path && signedRow.signedUrl) signedUrls.set(signedRow.path, signedRow.signedUrl);
  }
  return signedUrls;
}

interface DirectoryRow {
  user_id: string;
  email: string | null;
  registered_at: string;
  email_verified: boolean;
  full_name: string | null;
  username: string | null;
  country: string | null;
  city: string | null;
  bio: string | null;
  occupation: string | null;
  avatar_path: string | null;
  role_slug: string | null;
  role_name: string | null;
  account_status: AccountStatus;
  total_count: number;
  last_sign_in_at: string | null;
  profile_completion: number | null;
  member_verified: boolean | null;
}

export async function listUsers(user: AuthenticatedUser, query: UserDirectoryQuery): Promise<UserDirectoryPage> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client.rpc('role_management_list_users', {
    p_search: query.q ?? null,
    p_role: query.role ?? null,
    p_status: query.status ?? null,
    p_verification: query.verification ?? null,
    p_sort: query.sort,
    p_page: query.page,
    p_limit: query.limit,
  });
  if (error) throwDatabaseError(error);

  const rows = (data ?? []) as DirectoryRow[];
  const total = Number(rows[0]?.total_count ?? 0);
  const signedUrls = await signAvatarPaths(rows.map((row) => row.avatar_path));

  return {
    items: rows.map((row): UserDirectoryItem => ({
      userId: row.user_id,
      email: row.email,
      registeredAt: row.registered_at,
      emailVerified: row.email_verified,
      memberVerified: row.member_verified === true,
      fullName: row.full_name,
      username: row.username,
      country: row.country,
      city: row.city,
      bio: row.bio,
      occupation: row.occupation,
      avatarUrl: row.avatar_path ? signedUrls.get(row.avatar_path) ?? null : null,
      roleSlug: row.role_slug,
      roleName: row.role_name,
      accountStatus: row.account_status,
      lastSignInAt: row.last_sign_in_at,
      profileCompletion: Number(row.profile_completion ?? 0),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getUserDetail(user: AuthenticatedUser, targetId: string): Promise<AdminUserDetail> {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_user_detail', {
    p_user: targetId,
  });
  if (error) throwDatabaseError(error);
  if (!data || typeof data !== 'object') {
    throw new AppError(404, 'USER_NOT_FOUND', 'That member was not found');
  }
  const raw = data as Record<string, unknown>;
  const avatarPath = typeof raw.avatarPath === 'string' ? raw.avatarPath : null;
  const signedUrls = await signAvatarPaths([avatarPath]);
  const interests: AdminUserInterest[] = Array.isArray(raw.interests)
    ? raw.interests.flatMap((item): AdminUserInterest[] => {
        if (!item || typeof item !== 'object') return [];
        const row = item as Record<string, unknown>;
        if (typeof row.id !== 'string' || typeof row.name !== 'string') return [];
        return [{
          id: row.id,
          name: row.name,
          category: typeof row.category === 'string' ? row.category : 'Additional interests',
          isCustom: row.isCustom === true,
        }];
      })
    : [];
  const restrictionRaw =
    raw.activeRestriction && typeof raw.activeRestriction === 'object'
      ? (raw.activeRestriction as Record<string, unknown>)
      : null;

  return {
    userId: typeof raw.userId === 'string' ? raw.userId : targetId,
    email: typeof raw.email === 'string' ? raw.email : null,
    registeredAt: typeof raw.registeredAt === 'string' ? raw.registeredAt : '',
    emailVerified: raw.emailVerified === true,
    memberVerified: raw.memberVerified === true,
    fullName: typeof raw.fullName === 'string' ? raw.fullName : null,
    username: typeof raw.username === 'string' ? raw.username : null,
    country: typeof raw.country === 'string' ? raw.country : null,
    city: typeof raw.city === 'string' ? raw.city : null,
    bio: typeof raw.bio === 'string' ? raw.bio : null,
    occupation: typeof raw.occupation === 'string' ? raw.occupation : null,
    avatarUrl: avatarPath ? signedUrls.get(avatarPath) ?? null : null,
    roleSlug: typeof raw.roleSlug === 'string' ? raw.roleSlug : null,
    roleName: typeof raw.roleName === 'string' ? raw.roleName : null,
    accountStatus: raw.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
    lastSignInAt: typeof raw.lastSignInAt === 'string' ? raw.lastSignInAt : null,
    profileCompletion:
      typeof raw.profileCompletion === 'number' && Number.isFinite(raw.profileCompletion)
        ? raw.profileCompletion
        : 0,
    interests,
    activeRestriction:
      restrictionRaw && typeof restrictionRaw.reason === 'string'
        ? {
            reason: restrictionRaw.reason,
            createdAt: typeof restrictionRaw.createdAt === 'string' ? restrictionRaw.createdAt : '',
            expiresAt: typeof restrictionRaw.expiresAt === 'string' ? restrictionRaw.expiresAt : null,
          }
        : null,
  };
}

export async function deactivateUser(
  user: AuthenticatedUser,
  targetId: string,
  reason: string,
): Promise<unknown> {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_deactivate_user', {
    p_user: targetId,
    p_reason: reason,
  });
  if (error) {
    if (error.code === '42501') {
      console.warn('[admin] account deactivation denied', { actorId: user.id, targetUserId: targetId });
    }
    throwDatabaseError(error);
  }
  return data;
}

export async function listRoles(user: AuthenticatedUser): Promise<{ roles: RoleView[]; permissions: PermissionView[] }> {
  const client = createUserClient(user.accessToken);
  const [rolesResult, permissionsResult, grantsResult] = await Promise.all([
    client.from('roles').select('id, slug, display_name, description, is_system, is_active').order('display_name'),
    client.from('permissions').select('id, slug, display_name, description, module').order('module').order('slug'),
    client.from('role_permissions').select('role_id, permission_id'),
  ]);
  if (rolesResult.error) throwDatabaseError(rolesResult.error);
  if (permissionsResult.error) throwDatabaseError(permissionsResult.error);
  if (grantsResult.error) throwDatabaseError(grantsResult.error);

  const roles = (rolesResult.data ?? []) as {
    id: string;
    slug: string;
    display_name: string;
    description: string;
    is_system: boolean;
    is_active: boolean;
  }[];
  const permissions = (permissionsResult.data ?? []) as {
    id: string;
    slug: string;
    display_name: string;
    description: string;
    module: string;
  }[];
  const grants = (grantsResult.data ?? []) as { role_id: string; permission_id: string }[];
  const permissionById = new Map(permissions.map((permission) => [permission.id, permission.slug]));

  return {
    roles: roles.map((role) => ({
      id: role.id,
      slug: role.slug,
      displayName: role.display_name,
      description: role.description,
      isSystem: role.is_system,
      isActive: role.is_active,
      permissionSlugs:
        role.slug === 'super_admin'
          ? permissions.map((permission) => permission.slug)
          : grants
              .filter((grant) => grant.role_id === role.id)
              .map((grant) => permissionById.get(grant.permission_id))
              .filter((slug): slug is string => Boolean(slug)),
    })),
    permissions: permissions.map((permission) => ({
      id: permission.id,
      slug: permission.slug,
      displayName: permission.display_name,
      description: permission.description,
      module: permission.module,
    })),
  };
}

export async function assignRole(
  user: AuthenticatedUser,
  targetId: string,
  roleSlug: string,
  reason: string,
  expiresAt: string | null,
) {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_assign_role', {
    p_user: targetId,
    p_role_slug: roleSlug,
    p_reason: reason,
    p_expires_at: expiresAt,
  });
  if (error) {
    if (error.code === '42501') {
      console.warn('[admin] role assignment denied', {
        actorId: user.id,
        targetUserId: targetId,
        roleSlug,
      });
    }
    throwDatabaseError(error);
  }
  return data;
}

export async function setAccountStatus(
  user: AuthenticatedUser,
  targetId: string,
  input: AccountStatusInput,
) {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_set_account_status', {
    p_user: targetId,
    p_status: input.status,
    p_reason: input.reason ?? null,
    p_expires_at: input.expiresAt ?? null,
  });
  if (error) throwDatabaseError(error);
  await triggerAccountStatusChanged({
    userId: targetId,
    status: input.status,
    expiresAt: input.expiresAt ?? null,
  });
  return data;
}

export async function updateProfile(
  user: AuthenticatedUser,
  targetId: string,
  input: {
    fullName: string | null;
    username: string | null;
    country: string | null;
    city: string | null;
    bio: string | null;
    occupation: string | null;
  },
): Promise<void> {
  const { error } = await createUserClient(user.accessToken).rpc('role_management_update_profile', {
    p_user: targetId,
    p_full_name: input.fullName,
    p_username: input.username,
    p_country: input.country,
    p_city: input.city,
    p_bio: input.bio,
    p_occupation: input.occupation,
  });
  if (error) throwDatabaseError(error);
}

export async function getRoleHistory(user: AuthenticatedUser, targetId: string): Promise<RoleHistoryItem[]> {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_role_history', {
    p_user: targetId,
  });
  if (error) throwDatabaseError(error);
  return ((data ?? []) as {
    id: string;
    previous_role: string | null;
    new_role: string;
    expires_at: string | null;
    action: string;
    performed_by: string | null;
    reason: string;
    created_at: string;
  }[]).map((row) => ({
    id: row.id,
    previousRole: row.previous_role,
    newRole: row.new_role,
    expiresAt: row.expires_at,
    action: row.action,
    performedBy: row.performed_by,
    reason: row.reason,
    createdAt: row.created_at,
  }));
}

export async function saveRole(user: AuthenticatedUser, slug: string, input: SaveRoleInput | UpdateRoleInput, creating: boolean) {
  const body = input as SaveRoleInput;
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_save_role', {
    p_slug: slug,
    p_display_name: body.displayName,
    p_description: body.description,
    p_active: body.isActive,
    p_create: creating,
  });
  if (error) throwDatabaseError(error);
  return data;
}

export async function savePermission(user: AuthenticatedUser, input: SavePermissionInput) {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_save_permission', {
    p_slug: input.slug,
    p_display_name: input.displayName,
    p_description: input.description,
    p_module: input.module,
  });
  if (error) throwDatabaseError(error);
  return data;
}

export async function deleteRole(user: AuthenticatedUser, slug: string): Promise<void> {
  const { error } = await createUserClient(user.accessToken).rpc('role_management_delete_role', {
    p_slug: slug,
  });
  if (error) throwDatabaseError(error);
}

export async function setRolePermissions(user: AuthenticatedUser, slug: string, input: SetRolePermissionsInput) {
  const { error } = await createUserClient(user.accessToken).rpc('role_management_set_permissions', {
    p_role_slug: slug,
    p_permission_slugs: input.permissionSlugs,
  });
  if (error) throwDatabaseError(error);
}

export async function listAudit(user: AuthenticatedUser, page: number, limit: number): Promise<AuditItem[]> {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_audit', {
    p_page: page,
    p_limit: limit,
  });
  if (error) throwDatabaseError(error);
  return ((data ?? []) as {
    id: string;
    actor_id: string | null;
    action: string;
    target_type: string | null;
    target_id: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
  }[]).map((row) => ({
    id: row.id,
    actorId: row.actor_id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    metadata: row.metadata,
    createdAt: row.created_at,
  }));
}

export async function getOverview(user: AuthenticatedUser): Promise<AdminOverview> {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_overview');
  if (error) throwDatabaseError(error);
  if (!data || typeof data !== 'object') {
    throw new AppError(503, 'ROLE_MANAGEMENT_FAILED', 'The overview could not be loaded');
  }
  const raw = data as {
    users?: Record<string, unknown>;
    roleCounts?: Record<string, unknown>;
    roles?: Record<string, unknown>;
    permissions?: Record<string, unknown>;
    restrictions?: Record<string, unknown>;
    recentAudit?: unknown;
  };
  const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
  const roleCounts: Record<string, number> = {};
  if (raw.roleCounts && typeof raw.roleCounts === 'object') {
    for (const [slug, value] of Object.entries(raw.roleCounts)) {
      roleCounts[slug] = count(value);
    }
  }
  const recentAudit = Array.isArray(raw.recentAudit)
    ? raw.recentAudit.flatMap((item): AdminOverviewAuditItem[] => {
        if (!item || typeof item !== 'object') return [];
        const row = item as Record<string, unknown>;
        if (typeof row.id !== 'string' || typeof row.action !== 'string' || typeof row.createdAt !== 'string') {
          return [];
        }
        return [{
          id: row.id,
          action: row.action,
          actorId: typeof row.actorId === 'string' ? row.actorId : null,
          targetType: typeof row.targetType === 'string' ? row.targetType : null,
          targetId: typeof row.targetId === 'string' ? row.targetId : null,
          createdAt: row.createdAt,
        }];
      })
    : [];

  return {
    users: {
      total: count(raw.users?.total),
      emailVerified: count(raw.users?.emailVerified),
      emailUnverified: count(raw.users?.emailUnverified),
      suspended: count(raw.users?.suspended),
    },
    roleCounts,
    roles: {
      total: count(raw.roles?.total),
      active: count(raw.roles?.active),
      custom: count(raw.roles?.custom),
    },
    permissions: {
      total: count(raw.permissions?.total),
      modules: count(raw.permissions?.modules),
    },
    restrictions: {
      active: count(raw.restrictions?.active),
      account: count(raw.restrictions?.account),
      messaging: count(raw.restrictions?.messaging),
    },
    recentAudit,
  };
}

export async function listEventCategories(user: AuthenticatedUser): Promise<any> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client.rpc('admin_event_categories');
  if (error) throwDatabaseError(error);
  return data;
}

export async function saveEventCategory(
  user: AuthenticatedUser,
  slug: string,
  input: { name: string; sortOrder?: number; isActive?: boolean },
  creating: boolean,
): Promise<any> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client.rpc('admin_save_event_category', {
    p_slug: slug,
    p_name: input.name,
    p_sort_order: input.sortOrder ?? null,
    p_is_active: input.isActive ?? null,
    p_create: creating,
  });
  if (error) throwDatabaseError(error);
  return data;
}

export async function setEventFeatured(
  user: AuthenticatedUser,
  eventId: string,
  featured: boolean,
): Promise<any> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client.rpc('admin_set_event_featured', {
    p_event: eventId,
    p_featured: featured,
  });
  if (error) throwDatabaseError(error);
  return data;
}

export async function listCommunityCategories(user: AuthenticatedUser): Promise<any> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client.rpc('admin_community_taxonomy');
  if (error) throwDatabaseError(error);
  return data;
}

export async function saveCommunityCategory(user: AuthenticatedUser, input: SaveCommunityCategoryInput, creating: boolean): Promise<any> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client.rpc('admin_save_community_category', {
    p_slug: input.slug,
    p_name: input.name,
    p_description: input.description,
    p_icon: input.icon,
    p_sort_order: input.sortOrder ?? null,
    p_is_active: input.isActive ?? null,
    p_create: creating,
  });
  if (error) throwDatabaseError(error);
  return data;
}

export async function saveCommunitySubcategory(
  user: AuthenticatedUser,
  input: SaveCommunitySubcategoryInput,
  creating: boolean,
  categorySlug?: string,
): Promise<any> {
  const client = createUserClient(user.accessToken);
  const p_category = categorySlug ?? null;
  const { data, error } = await client.rpc('admin_save_community_subcategory', {
    p_id: null,
    p_category_slug: p_category,
    p_name: input.name,
    p_slug: input.slug,
    p_description: input.description,
    p_sort_order: input.sortOrder ?? null,
    p_is_active: input.isActive ?? null,
    p_create: creating,
  });
  if (error) throwDatabaseError(error);
  return data;
}

export async function reorderCommunityCategories(user: AuthenticatedUser, slugs: string[]): Promise<void> {
  const client = createUserClient(user.accessToken);
  const { error } = await client.rpc('admin_reorder_community_categories', { p_slugs: slugs });
  if (error) throwDatabaseError(error);
}

export async function updateCommunityCategory(user: AuthenticatedUser, input: SaveCommunityCategoryInput): Promise<any> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client.rpc('admin_save_community_category', {
    p_slug: input.slug,
    p_name: input.name,
    p_description: input.description,
    p_icon: input.icon,
    p_sort_order: input.sortOrder ?? null,
    p_is_active: input.isActive ?? null,
    p_create: false,
  });
  if (error) throwDatabaseError(error);
  return data;
}

export async function updateCommunitySubcategory(
  user: AuthenticatedUser,
  input: SaveCommunitySubcategoryInput,
  subcategoryId: string,
): Promise<any> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client.rpc('admin_save_community_subcategory', {
    p_id: subcategoryId,
    p_category_slug: null,
    p_name: input.name,
    p_slug: input.slug,
    p_description: input.description,
    p_sort_order: input.sortOrder ?? null,
    p_is_active: input.isActive ?? null,
    p_create: false,
  });
  if (error) throwDatabaseError(error);
  return data;
}

export async function listRestrictions(user: AuthenticatedUser): Promise<ActiveRestrictionItem[]> {
  const { data, error } = await createUserClient(user.accessToken).rpc('role_management_active_restrictions');
  if (error) throwDatabaseError(error);
  return ((data ?? []) as {
    restriction_id: string;
    user_id: string;
    email: string | null;
    role_slug: string | null;
    kind: 'ACCOUNT' | 'MESSAGING';
    reason: string;
    created_at: string;
    expires_at: string | null;
  }[]).map((row) => ({
    restrictionId: row.restriction_id,
    userId: row.user_id,
    email: row.email,
    roleSlug: row.role_slug,
    kind: row.kind,
    reason: row.reason,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));
}
