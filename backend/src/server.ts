import { createApp } from './app.js';
import { assertServerPort, config, hasSupabaseConfig } from './config/env.js';
import { startEventReminderWorker } from './modules/events/eventReminder.service.js';
import { resumeStatusVideoJobs } from './modules/statuses/statusVideoJob.worker.js';

assertServerPort();

const app = createApp();

const stopReminderWorker = startEventReminderWorker();
void resumeStatusVideoJobs();

const server = app.listen(config.port, () => {
  console.log(`Diaspora KE API listening on http://localhost:${config.port}`);
  console.log(`Health check: http://localhost:${config.port}/api/health`);
  if (!hasSupabaseConfig()) {
    console.warn('Supabase is not configured yet. Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env.');
  }
});

function shutdown(signal: string): void {
  console.log(`\n${signal} received. Closing server...`);
  stopReminderWorker();
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
