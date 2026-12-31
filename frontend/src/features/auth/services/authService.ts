import type { Session } from '@supabase/supabase-js';
import { apiRequest } from '../../../services/api';
import { isSupabaseConfigured, requireSupabase, supabase } from '../../../services/supabase';
import type { RegisterValues } from '../validation/authSchemas';

/**
 * All authentication operations go through Supabase Auth. There is no second
 * login system, and no password is ever stored or read by our own code.
 */

const appBaseUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin);
const callbackUrl = () => new URL('auth/callback', appBaseUrl()).toString();
const resetUrl = () => new URL('reset-password', appBaseUrl()).toString();

export function mapAuthError(error: unknown): string {
  if (!isSupabaseConfigured) {
    return 'Sign-in is not available on this build: Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY), then rebuild and redeploy.';
  }

  const message = error instanceof Error ? error.message : String(error);
  const normalised = message.toLowerCase();

  if (normalised.includes('failed to fetch') || normalised.includes('network')) {
    return 'Cannot reach the authentication service. Check your connection and try again.';
  }
  if (normalised.includes('invalid login credentials')) {
    return 'Email or password is not correct.';
  }
  if (normalised.includes('email not confirmed')) {
    return 'Verify your email address first. Check your inbox for the confirmation link.';
  }
  if (normalised.includes('already registered') || normalised.includes('already been registered')) {
    return 'An account with this email may already exist. Log in, or reset your password if you forgot it.';
  }
  if (normalised.includes('rate limit') || normalised.includes('after') && normalised.includes('seconds')) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (normalised.includes('password should be')) {
    return 'That password is not strong enough. Use at least 8 characters with a letter and a number.';
  }
  if (normalised.includes('same password')) {
    return 'Choose a password you have not used before.';
  }
  return 'Something went wrong. Please try again, or contact the team if it continues.';
}

export interface SignUpResult {
  needsEmailVerification: boolean;
  /** True when Supabase hides an existing account behind a successful call. */
  mayAlreadyExist: boolean;
}

export async function signUpWithEmail(values: RegisterValues): Promise<SignUpResult> {
  requireSupabase();

  const { data, error } = await supabase.auth.signUp({
    email: values.email,
    password: values.password,
    options: {
      emailRedirectTo: callbackUrl(),
      data: {
        full_name: values.fullName,
        country_of_residence: values.countryOfResidence,
        city_of_residence: values.cityOfResidence,
      },
    },
  });

  if (error) throw new Error(mapAuthError(error));

  // With email confirmation on, Supabase returns a user but no session.
  // For an address that already exists it returns an empty identity list.
  return {
    needsEmailVerification: !data.session,
    mayAlreadyExist: Boolean(data.user && data.user.identities && data.user.identities.length === 0),
  };
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  requireSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(mapAuthError(error));
}

export async function signOut(): Promise<void> {
  if (!isSupabaseConfigured) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    // The server call can fail (offline, expired token). The local session must
    // still end, so the member is not stuck signed in on this device.
    await forceLocalSignOut();
    throw new Error(mapAuthError(error));
  }
}

/** Clears the stored session on this device only. Never fails on network errors. */
export async function forceLocalSignOut(): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Nothing more can be done locally; the caller clears its own state.
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  requireSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: resetUrl(),
  });
  // Unknown addresses also succeed, so the page always shows the same message.
  if (error) throw new Error(mapAuthError(error));
}

export async function updatePassword(password: string): Promise<void> {
  requireSupabase();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(mapAuthError(error));
}

export async function resendVerificationEmail(email: string): Promise<string> {
  const data = await apiRequest<{ email: string }>('/auth/resend-verification', {
    method: 'POST',
    body: { email },
  });
  return `We sent another verification email to ${data.email}.`;
}

export async function getSession(): Promise<Session | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}
