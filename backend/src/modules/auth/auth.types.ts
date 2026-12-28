import type { AppRole } from '../../types/auth.js';

export interface AuthUserView {
  id: string;
  email: string | null;
  emailVerified: boolean;
  role: AppRole | null;
  roleSlug: string | null;
  roleName: string | null;
  permissions: string[];
  accountStatus: 'ACTIVE' | 'SUSPENDED' | 'UNKNOWN';
  restriction: { reason: string; expiresAt: string | null } | null;
}

export interface AuthProfileSummary {
  exists: boolean;
  fullName: string | null;
  username: string | null;
  /** True when the member still has to add a name, country or city. */
  needsCompletion: boolean;
}

export interface AuthMeView {
  user: AuthUserView;
  profile: AuthProfileSummary;
}

export interface AuthStatusView {
  authenticated: true;
  emailVerified: boolean;
  role: AppRole | null;
  canManageProfile: boolean;
}
