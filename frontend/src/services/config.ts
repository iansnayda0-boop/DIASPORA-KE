/**
 * Central frontend runtime configuration.
 *
 * Only public build-time values belong here. Vite exposes every VITE_*
 * variable to the browser, so service-role keys and other secrets must never
 * be stored in these variables.
 */

type ViteEnv = Record<string, string | boolean | undefined>;
const env = import.meta.env as unknown as ViteEnv;

function read(name: string): string {
  const value = env[name];
  return typeof value === 'string' ? value.trim() : '';
}

function parseHttpUrl(value: string, name: string): { url: string | null; error: string | null } {
  if (!value) return { url: null, error: `${name} is missing` };
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { url: null, error: `${name} must start with https:// or http://` };
    }
    return { url: parsed.toString().replace(/\/+$/, ''), error: null };
  } catch {
    return { url: null, error: `${name} is not a valid URL` };
  }
}

function looksLikeSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as {
      role?: unknown;
    };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ Supabase
const rawSupabaseUrl = read('VITE_SUPABASE_URL');
const rawSupabaseKey =
  read('VITE_SUPABASE_ANON_KEY') || read('VITE_SUPABASE_PUBLISHABLE_KEY');

const supabaseErrors: string[] = [];
const parsedSupabaseUrl = parseHttpUrl(rawSupabaseUrl, 'VITE_SUPABASE_URL');
if (parsedSupabaseUrl.error) supabaseErrors.push(parsedSupabaseUrl.error);
if (!rawSupabaseKey) {
  supabaseErrors.push('VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) is missing');
} else if (looksLikeSecretKey(rawSupabaseKey)) {
  supabaseErrors.push(
    'A secret or service-role key was supplied for VITE_SUPABASE_ANON_KEY. Use the public publishable/anon key only.',
  );
}

const supabaseConfigError =
  supabaseErrors.length > 0
    ? `Supabase is not configured in this build: ${supabaseErrors.join('; ')}. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY), then rebuild and redeploy.`
    : null;

export const supabaseConfig = {
  url: parsedSupabaseUrl.url ?? '',
  key: rawSupabaseKey,
  configured: supabaseConfigError === null,
  error: supabaseConfigError,
} as const;

// ----------------------------------------------------------------------- API
// Development may use localhost. A production build must receive VITE_API_URL
// from the environment or the backend address would silently point at a
// visitor's own machine.
const rawApiUrl = read('VITE_API_URL') || (env.PROD ? '' : 'http://localhost:5000/api');
const parsedApiUrl = parseHttpUrl(rawApiUrl, 'VITE_API_URL');
const apiConfigError = parsedApiUrl.error
  ? `The backend API address is not configured in this build: ${parsedApiUrl.error}. Set VITE_API_URL to the deployed backend URL ending in /api, then rebuild and redeploy.`
  : null;

export const apiConfig = {
  url: parsedApiUrl.url ?? '',
  configured: apiConfigError === null,
  error: apiConfigError,
} as const;
