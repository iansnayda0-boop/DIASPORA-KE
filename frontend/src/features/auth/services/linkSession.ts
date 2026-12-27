import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../../../services/supabase';

/**
 * Waits until supabase-js has a session.
 *
 * The email link and the recovery link both end on a page of this app. With the
 * PKCE flow, supabase-js reads the one-time code from the address and exchanges
 * it itself. The page must not exchange the same code again: the second call
 * fails and can cancel the first one. Polling the session is safe and simple.
 */
export async function waitForSession(timeoutMs = 8000, intervalMs = 250): Promise<Session | null> {
  if (!isSupabaseConfigured) return null;

  const deadline = Date.now() + timeoutMs;

  for (;;) {
    const { data } = await supabase.auth.getSession();
    if (data.session) return data.session;
    if (Date.now() >= deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** Reads error details that Supabase can put in the query string or the hash. */
export function readLinkError(): string | null {
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const description = search.get('error_description') ?? hash.get('error_description');
  const code = search.get('error') ?? hash.get('error');

  if (description) return description.replace(/\+/g, ' ');
  if (code === 'access_denied') return 'This link was cancelled or is no longer valid.';
  return null;
}
