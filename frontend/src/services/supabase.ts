import { createClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client. Only the public URL and the publishable (anon) key
 * belong here. The service role key must never reach this bundle.
 *
 * Session handling is left to supabase-js: it stores the session, refreshes the
 * access token and reads the tokens from the email links.
 */
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

// The client needs a syntactically valid URL even when the project is not
// configured yet. Calls fail with a clear message from requireSupabase().
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseKey || 'public-anon-key-placeholder',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
  },
);

export function requireSupabase(): void {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.',
    );
  }
}
