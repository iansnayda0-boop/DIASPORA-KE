import { getAdminClient } from '../../config/supabase.js';
import { config } from '../../config/env.js';
import { triggerEventReminder } from '../notifications/services/notificationTriggers.service.js';

const MINUTE = 60_000;
const DEFAULT_INTERVAL_MS = 5 * MINUTE;

interface ReminderEventRow {
  id: string;
  title: string;
  start_at: string;
}

export interface ReminderRunStats {
  eventsChecked: number;
  remindersSent: number;
  errors: number;
}

/**
 * One reminder pass. Only CONFIRMED registrations get reminders, and only for
 * published, visible events that have not started. The dedupe key in notify()
 * makes repeated passes idempotent (for example when two servers run together).
 *
 * Buckets:
 *   24h reminder: event starts in 23 to 26 hours
 *   1h reminder:  event starts in 45 to 90 minutes
 */
export async function dispatchEventReminders(
  now: Date = new Date(),
): Promise<ReminderRunStats> {
  const stats: ReminderRunStats = { eventsChecked: 0, remindersSent: 0, errors: 0 };
  if (!config.supabase.url || !config.supabase.serviceRoleKey) return stats;

  const admin = getAdminClient();
  const horizon = new Date(now.getTime() + 26 * 60 * MINUTE);

  const { data: events, error } = await admin
    .from('events')
    .select('id, title, start_at')
    .eq('status', 'PUBLISHED')
    .eq('hidden_by_moderation', false)
    .gt('start_at', now.toISOString())
    .lte('start_at', horizon.toISOString())
    .order('start_at', { ascending: true })
    .limit(200);

  if (error) {
    throw new Error(`Could not load events for reminders (${error.code ?? 'unknown'})`);
  }

  const rows = (events ?? []) as ReminderEventRow[];
  stats.eventsChecked = rows.length;
  if (rows.length === 0) return stats;

  const due: { event: ReminderEventRow; hoursBefore: number }[] = [];
  for (const event of rows) {
    const diffMinutes = (Date.parse(event.start_at) - now.getTime()) / MINUTE;
    if (diffMinutes >= 45 && diffMinutes <= 90) {
      due.push({ event, hoursBefore: 1 });
    } else if (diffMinutes >= 23 * 60 && diffMinutes <= 26 * 60) {
      due.push({ event, hoursBefore: 24 });
    }
  }
  if (due.length === 0) return stats;

  const { data: attendees, error: attendeeError } = await admin
    .from('event_attendees')
    .select('event_id, user_id')
    .in('event_id', due.map((item) => item.event.id))
    .eq('registration_status', 'CONFIRMED');

  if (attendeeError) {
    throw new Error(`Could not load attendees for reminders (${attendeeError.code ?? 'unknown'})`);
  }

  const byEvent = new Map<string, string[]>();
  for (const row of (attendees ?? []) as { event_id: string; user_id: string }[]) {
    const list = byEvent.get(row.event_id) ?? [];
    list.push(row.user_id);
    byEvent.set(row.event_id, list);
  }

  for (const { event, hoursBefore } of due) {
    for (const userId of byEvent.get(event.id) ?? []) {
      try {
        await triggerEventReminder({
          eventId: event.id,
          title: event.title,
          userId,
          hoursBefore,
        });
        stats.remindersSent += 1;
      } catch (reminderError) {
        stats.errors += 1;
        console.error('[event-reminders] reminder failed', {
          eventId: event.id,
          code: reminderError instanceof Error ? reminderError.message.slice(0, 80) : 'unknown',
        });
      }
    }
  }

  return stats;
}

/**
 * Starts the in-process scheduler. It does not depend on a browser tab. If the
 * process restarts, the next pass picks up whatever is still in the window;
 * dedupe keys stop duplicate notifications.
 */
export function startEventReminderWorker(intervalMs?: number): () => void {
  if (process.env.EVENT_REMINDERS_DISABLED === 'true') {
    console.log('Event reminder worker is disabled by EVENT_REMINDERS_DISABLED.');
    return () => undefined;
  }
  if (!config.supabase.url || !config.supabase.serviceRoleKey) {
    console.warn(
      'Event reminder worker skipped: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.',
    );
    return () => undefined;
  }

  const configured = Number(process.env.EVENT_REMINDER_INTERVAL_MS);
  const every = Math.max(
    60_000,
    Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_INTERVAL_MS,
  );

  let running = false;
  let interval: ReturnType<typeof setInterval> | null = null;
  const pass = () => {
    if (running) return;
    running = true;
    dispatchEventReminders()
      .then((stats) => {
        if (stats.remindersSent > 0 || stats.errors > 0) {
          console.log('Event reminder pass:', JSON.stringify(stats));
        }
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'unknown error';
        if (message.includes('(42501)')) {
          console.warn(
            'Event reminder worker disabled: the configured SUPABASE_SERVICE_ROLE_KEY is not authorized.',
          );
          if (interval) clearInterval(interval);
          return;
        }
        console.error('Event reminder pass failed:', message);
      })
      .finally(() => {
        running = false;
      });
  };

  const first = setTimeout(pass, 10_000);
  interval = setInterval(pass, every);
  console.log(`Event reminder worker is running every ${Math.round(every / 1000)} seconds.`);

  return () => {
    clearTimeout(first);
    if (interval) clearInterval(interval);
  };
}
