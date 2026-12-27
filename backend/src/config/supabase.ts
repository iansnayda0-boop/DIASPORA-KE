import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from './env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Supabase access levels (see docs/decisions.md, AD-04):
 *  - getAuthClient()      public key, no session. Used to verify access tokens.
 *  - createUserClient()   public key plus a user token. Row-Level Security applies.
 *  - getAdminClient()     service role key. Bypasses RLS. Server only.
 */

let authClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(config.supabase.url && config.supabase.anonKey);
}

export function assertSupabaseConfigured(): void {
  if (!isSupabaseConfigured()) {
    throw new AppError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'The authentication service is not configured on the server yet',
    );
  }
}

export function getAuthClient(): SupabaseClient {
  assertSupabaseConfigured();
  authClient ??= createClient(config.supabase.url, config.supabase.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return authClient;
}

export function createUserClient(accessToken: string): SupabaseClient {
  assertSupabaseConfigured();
  return createClient(config.supabase.url, config.supabase.anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export function getAdminClient(): SupabaseClient {
  if (!config.supabase.url || !config.supabase.serviceRoleKey) {
    throw new AppError(
      503,
      'SUPABASE_ADMIN_NOT_CONFIGURED',
      'The storage service is not configured on the server yet',
    );
  }
  adminClient ??= createClient(config.supabase.url, config.supabase.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return adminClient;
}
