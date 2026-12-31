import 'dotenv/config';
import { getAdminClient } from '../config/supabase.js';

/**
 * Fallback status expiry worker. Use this when pg_cron is not available in the
 * Supabase project. The database function hides expired statuses immediately
 * and this call removes expired rows and unused media objects.
 */
async function main(): Promise<void> {
  const limit = Math.min(Math.max(Number(process.argv[2] ?? 200), 1), 1000);
  const { data, error } = await getAdminClient().rpc('cleanup_expired_statuses', {
    p_limit: limit,
  });
  if (error) {
    console.error('[status] cleanup failed', { code: error.code, message: error.message });
    process.exitCode = 1;
    return;
  }
  console.log(`[status] removed ${Number(data ?? 0)} expired statuses`);
}

main().catch((error: unknown) => {
  console.error('[status] cleanup failed', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
