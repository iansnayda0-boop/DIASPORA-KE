/**
 * Email outbox runner / inspection tool.
 *
 *   npm run emails:dispatch -w backend              process one batch
 *   npm run emails:dispatch -w backend -- --loop    keep processing every minute
 *   npm run emails:dispatch -w backend -- --stats   only print queue counts
 *
 * Uses backend/.env. Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * RESEND_API_KEY and EMAIL_FROM. Passwords, keys and message contents are
 * never printed.
 */
import 'dotenv/config';
import { config } from '../config/env.js';
import { getAdminClient } from '../config/supabase.js';
import { isEmailConfigured } from '../modules/email/index.js';
import { dispatchPendingEmails } from '../modules/notifications/services/notificationDispatcher.service.js';

async function queueCounts(): Promise<Record<string, number>> {
  const admin = getAdminClient();
  const counts: Record<string, number> = {};
  for (const status of ['PENDING', 'PROCESSING', 'SENT', 'FAILED']) {
    const { count, error } = await admin
      .from('notification_email_outbox')
      .select('id', { count: 'exact', head: true })
      .eq('status', status);
    if (error) throw new Error(`Could not read outbox counts (${error.code ?? 'unknown'})`);
    counts[status] = count ?? 0;
  }
  return counts;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));

  if (!config.supabase.url || !config.supabase.serviceRoleKey) {
    console.error('Supabase service role is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
    process.exitCode = 1;
    return;
  }

  if (args.has('--stats')) {
    console.log('Queue counts:', JSON.stringify(await queueCounts()));
    return;
  }

  if (!isEmailConfigured()) {
    console.warn('Email is not configured (RESEND_API_KEY / EMAIL_FROM missing). Pending rows are kept.');
  }

  const runOnce = async () => {
    const stats = await dispatchPendingEmails({ limit: 50 });
    console.log('Dispatch pass:', JSON.stringify(stats));
    console.log('Queue counts:', JSON.stringify(await queueCounts()));
  };

  await runOnce();

  if (args.has('--loop')) {
    console.log('Email dispatcher is running every 60 seconds. Press Ctrl+C to stop.');
    setInterval(() => {
      runOnce().catch((error: unknown) => {
        console.error('Dispatch pass failed:', error instanceof Error ? error.message : 'unknown error');
      });
    }, 60_000);
  }
}

main().catch((error: unknown) => {
  console.error('Email dispatcher failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
});
