import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string, fallback = ''): string {
  return process.env[name]?.trim() || fallback;
}

const nodeEnv = optional('NODE_ENV', 'development');

export const config = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port: Number(optional('PORT', '5000')),
  frontendUrl: optional('FRONTEND_URL', 'http://localhost:5173'),
  supabase: {
    url: optional('SUPABASE_URL'),
    anonKey: optional('SUPABASE_ANON_KEY'),
    // Server only. Used by trusted backend operations in later phases.
    serviceRoleKey: optional('SUPABASE_SERVICE_ROLE_KEY'),
  },
  // Email (server only). Never exposed to the client bundle.
  resendApiKey: optional('RESEND_API_KEY'),
  emailFrom: optional('EMAIL_FROM'),
  appBaseUrl: optional('APP_BASE_URL', optional('FRONTEND_URL', 'http://localhost:5173')),
} as const;

export function assertServerPort(port = config.port): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
}

export function hasSupabaseConfig(): boolean {
  return Boolean(config.supabase.url && config.supabase.anonKey);
}

export { required };
