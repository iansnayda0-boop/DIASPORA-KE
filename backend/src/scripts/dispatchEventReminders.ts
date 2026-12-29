/**
 * Event reminder runner.
 *
 *   npm run events:reminders -w backend           run one pass
 *   npm run events:reminders -w backend -- --loop run every 5 minutes
 *
 * Uses backend/.env with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. The API
 * server also runs the same worker in-process unless EVENT_REMINDERS_DISABLED
 * is true, so a separate cron or this --loop script is optional.
 */
import 'dotenv/config';
import { hasSupabaseConfig } from '../config/env.js';
import {
  dispatchEventReminders,
  startEventReminderWorker,
} from '../modules/events/eventReminder.service.js';

async function main(): Promise<void> {
  if (!hasSupabaseConfig()) {
    console.error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
    process.exitCode = 1;
    return;
  }

  const args = new Set(process.argv.slice(2));
  if (args.has('--loop')) {
    startEventReminderWorker();
    return;
  }

  const stats = await dispatchEventReminders();
  console.log('Reminder pass:', JSON.stringify(stats));
}

main().catch((error: unknown) => {
  console.error('Reminder runner failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
});
