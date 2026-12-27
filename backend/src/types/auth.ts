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
  /** Null when the role could not be loaded. Deny access in that case. */
  role: AppRole | null;
  accessToken: string;
}
