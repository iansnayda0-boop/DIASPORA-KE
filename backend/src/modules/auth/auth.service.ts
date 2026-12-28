import { config } from '../../config/env.js';
import { createUserClient, getAuthClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import type { AuthMeView, AuthProfileSummary, AuthStatusView } from './auth.types.js';

async function readProfileSummary(user: AuthenticatedUser): Promise<AuthProfileSummary> {
  const client = createUserClient(user.accessToken);
  const { data, error } = await client
    .from('profiles')
    .select('full_name, username, country_of_residence, city_of_residence')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    // The profile summary is helpful, not essential. A missing table must not
    // block sign-in, so report "not complete" and let the profile page fail
    // with its own clear message.
    console.error('[auth] could not read profile summary', { code: error.code });
    return { exists: false, fullName: null, username: null, needsCompletion: true };
  }

  if (!data) {
    return { exists: false, fullName: null, username: null, needsCompletion: true };
  }

  const row = data as {
    full_name: string | null;
    username: string | null;
    country_of_residence: string | null;
    city_of_residence: string | null;
  };

  const needsCompletion = !row.full_name || !row.country_of_residence || !row.city_of_residence;

  return {
    exists: true,
    fullName: row.full_name,
    username: row.username,
    needsCompletion,
  };
}

export async function getMe(user: AuthenticatedUser): Promise<AuthMeView> {
  return {
    user: {
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
      role: user.role,
      roleSlug: user.rbacRole,
      roleName: user.rbacRoleName,
      permissions: user.permissions,
      accountStatus: user.accountStatus,
      restriction: user.accountRestriction,
    },
    profile: await readProfileSummary(user),
  };
}

export function getStatus(user: AuthenticatedUser): AuthStatusView {
  return {
    authenticated: true,
    emailVerified: user.emailVerified,
    role: user.role,
    canManageProfile: user.emailVerified,
  };
}

/**
 * Sends the Supabase confirmation email again. The response is always the same
 * whether or not the address belongs to an account, so this endpoint cannot be
 * used to discover registered emails.
 */
export async function resendVerificationEmail(email: string): Promise<void> {
  const { error } = await getAuthClient().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: `${config.frontendUrl}/auth/callback` },
  });

  if (error) {
    if (error.status === 429) {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Please wait a minute before you ask for another email',
      );
    }
    // Unknown address, already verified, or provider problem: do not disclose.
    console.warn('[auth] resend verification did not complete', { code: error.code });
  }
}
