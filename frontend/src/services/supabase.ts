import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfig } from './config';

/**
 * Browser Supabase client. Only the public URL and the publishable (anon) key
 * belong here. The service role key must never reach this bundle.
 *
 * Session handling is left to supabase-js: it stores the session, refreshes the
 * access token and reads the tokens from the email links.
 *
 * This module is the single place that creates the client. Every feature
 * imports this instance instead of calling createClient again.
 */
export const isSupabaseConfigured = supabaseConfig.configured;
export const supabaseUrl = supabaseConfig.url;
export const supabaseConfigError = supabaseConfig.error;

function disabledSupabaseClient(): SupabaseClient {
  const fail = (): never => {
    throw new Error(
      supabaseConfig.error ?? 'Supabase is not configured in this build.',
    );
  };
  const disabledProxy = new Proxy(
    {},
    {
      get: () => fail,
    },
  );
  return {
    auth: disabledProxy,
    storage: { from: fail },
    channel: fail,
    removeChannel: fail,
    from: fail,
    rpc: fail,
  } as unknown as SupabaseClient;
}

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error(supabaseConfig.error ?? 'Supabase is not configured in this build.');
  }
  if (!client) {
    client = createClient(supabaseConfig.url, supabaseConfig.key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    });
  }
  return client;
}

// A single shared instance. When configuration is missing this is a safe
// disabled object: importing modules still works and any actual call fails
// with the configuration error instead of attempting a fake connection.
export const supabase: SupabaseClient = isSupabaseConfigured
  ? getSupabaseClient()
  : disabledSupabaseClient();

export function requireSupabase(): void {
  if (!isSupabaseConfigured) {
    throw new Error(
      supabaseConfig.error ?? 'Supabase is not configured in this build.',
    );
  }
}
