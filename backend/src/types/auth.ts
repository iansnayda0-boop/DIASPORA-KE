export const APP_ROLES = [
  'VISITOR',
  'DIASPORA_MEMBER',
  'COMMUNITY_ORGANISER',
  'MODERATOR',
  'ADMINISTRATOR',
] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const PROFILE_VISIBILITIES = ['PUBLIC', 'MEMBERS', 'PRIVATE'] as const;
export type ProfileVisibility = (typeof PROFILE_VISIBILITIES)[number];

export interface AuthenticatedUser {
  /** Supabase Auth user id. Always taken from the verified token. */
  id: string;
  email: string | null;
  emailVerified: boolean;
  /** Compatibility projection for modules that have not migrated to permissions. */
  role: AppRole | null;
  /** Canonical database-backed role slug. Null means authorization could not be loaded. */
  rbacRole: string | null;
  rbacRoleName: string | null;
  /** Resolved on every request; never taken from user metadata or client input. */
  permissions: string[];
  accountStatus: 'ACTIVE' | 'SUSPENDED' | 'UNKNOWN';
  accountRestriction: { reason: string; expiresAt: string | null } | null;
  accessToken: string;
}
