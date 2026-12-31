import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type {
  EmailOutboxRow,
  NotificationCategory,
  NotificationRow,
  NotificationType,
} from './notification.types.js';

const NOT_READY = 'The notification tables are not set up on the server yet';

function notificationError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage: string,
): AppError {
  return mapPhaseError(
    error,
    NOT_READY,
    new AppError(500, 'NOTIFICATION_STORE_ERROR', fallbackMessage),
  );
}

function isDuplicate(error: { code?: string } | null): boolean {
  if (!error) return false;
  return error.code === '23505';
}

// ------------------------------------------------------------------- admin

export interface NewNotification {
  user_id: string;
  category: NotificationCategory;
  type: NotificationType;
  title: string;
  body: string;
  link_path: string | null;
  related_entity_type: string | null;
  related_entity_id: string | null;
  dedupe_key: string | null;
}

/** Server-side insert. Returns null when the dedupe key already exists. */
export async function insertNotificationAdmin(
  row: NewNotification,
): Promise<NotificationRow | null> {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('notifications')
    .insert(row)
    .select('*')
    .single();
  if (error) {
    if (isDuplicate(error)) return null;
    throw notificationError(error, 'The notification could not be created');
  }
  return data as NotificationRow;
}

export interface NewOutboxRow {
  user_id: string;
  notification_id: string | null;
  category: NotificationCategory;
  notification_type: NotificationType;
  dedupe_key: string | null;
  subject: string;
  body: string;
  link_path: string | null;
}

/** Server-side insert. Returns false when the dedupe key already exists. */
export async function insertOutboxAdmin(row: NewOutboxRow): Promise<boolean> {
  const admin = getAdminClient();
  const { error } = await admin.from('notification_email_outbox').insert(row);
  if (error) {
    if (isDuplicate(error)) return false;
    throw notificationError(error, 'The email record could not be created');
  }
  return true;
}

export async function listPendingOutbox(limit: number): Promise<EmailOutboxRow[]> {
  const admin = getAdminClient();
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from('notification_email_outbox')
    .select('*')
    .eq('status', 'PENDING')
    .lte('next_attempt_at', now)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw notificationError(error, 'The email queue could not be read');
  return (data ?? []) as EmailOutboxRow[];
}

/** Claims one row so two workers cannot send the same email. */
export async function claimOutboxRow(id: string): Promise<EmailOutboxRow | null> {
  const admin = getAdminClient();
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from('notification_email_outbox')
    .update({ status: 'PROCESSING', locked_at: now, updated_at: now })
    .eq('id', id)
    .eq('status', 'PENDING')
    .select('*')
    .maybeSingle();
  if (error) throw notificationError(error, 'The email queue could not be claimed');
  return (data as EmailOutboxRow | null) ?? null;
}

export async function markOutboxSent(id: string, providerMessageId: string | null): Promise<void> {
  const admin = getAdminClient();
  const now = new Date().toISOString();
  const { error } = await admin
    .from('notification_email_outbox')
    .update({
      status: 'SENT',
      sent_at: now,
      provider_message_id: providerMessageId,
      last_error: null,
      locked_at: null,
      updated_at: now,
    })
    .eq('id', id);
  if (error) throw notificationError(error, 'The email status could not be saved');
}

export async function scheduleOutboxRetry(
  id: string,
  attempts: number,
  nextAttemptAt: string,
  lastError: string,
): Promise<void> {
  const admin = getAdminClient();
  const { error } = await admin
    .from('notification_email_outbox')
    .update({
      status: 'PENDING',
      attempts,
      next_attempt_at: nextAttemptAt,
      last_error: lastError.slice(0, 500),
      locked_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw notificationError(error, 'The email retry could not be saved');
}

export async function markOutboxFailed(id: string, attempts: number, lastError: string): Promise<void> {
  const admin = getAdminClient();
  const { error } = await admin
    .from('notification_email_outbox')
    .update({
      status: 'FAILED',
      attempts,
      last_error: lastError.slice(0, 500),
      locked_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw notificationError(error, 'The email failure could not be saved');
}

export async function listStaleOutbox(olderThanIso: string, limit: number): Promise<EmailOutboxRow[]> {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('notification_email_outbox')
    .select('*')
    .eq('status', 'PROCESSING')
    .lt('locked_at', olderThanIso)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw notificationError(error, 'The email queue could not be checked');
  return (data ?? []) as EmailOutboxRow[];
}


// -------------------------------------------------------------- user-scoped

export async function listNotifications(
  client: SupabaseClient,
  userId: string,
  options: {
    page: number;
    limit: number;
    unreadOnly: boolean;
    category?: NotificationCategory;
  },
): Promise<{ rows: NotificationRow[]; total: number }> {
  let query = client
    .from('notifications')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .is('deleted_at', null);

  if (options.unreadOnly) query = query.is('read_at', null);
  if (options.category) query = query.eq('category', options.category);

  const from = (options.page - 1) * options.limit;
  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + options.limit - 1);

  if (error) throw notificationError(error, 'Your notifications could not be loaded');
  return { rows: (data ?? []) as NotificationRow[], total: count ?? 0 };
}

export async function unreadCount(client: SupabaseClient, userId: string): Promise<number> {
  const { count, error } = await client
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
    .is('deleted_at', null);
  if (error) throw notificationError(error, 'Your unread count could not be loaded');
  return count ?? 0;
}

export async function unreadCountsByType(
  client: SupabaseClient,
  userId: string,
): Promise<{ byCategory: Record<string, number>; byType: Record<string, number>; total: number }> {
  const { data, error } = await client
    .from('notifications')
    .select('category, type')
    .eq('user_id', userId)
    .is('read_at', null)
    .is('deleted_at', null);
  if (error) throw notificationError(error, 'Your unread counts could not be loaded');
  const byCategory: Record<string, number> = {};
  const byType: Record<string, number> = {};
  const rows = (data ?? []) as { category: string; type: string }[];
  for (const row of rows) {
    byCategory[row.category] = (byCategory[row.category] ?? 0) + 1;
    byType[row.type] = (byType[row.type] ?? 0) + 1;
  }
  return { byCategory, byType, total: rows.length };
}

export async function findOwnNotification(
  client: SupabaseClient,
  userId: string,
  id: string,
): Promise<NotificationRow | null> {
  const { data, error } = await client
    .from('notifications')
    .select('*')
    .eq('id', id)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw notificationError(error, 'That notification could not be loaded');
  return (data as NotificationRow | null) ?? null;
}

export async function markNotificationRead(
  client: SupabaseClient,
  userId: string,
  id: string,
): Promise<NotificationRow | null> {
  const { data, error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .is('read_at', null)
    .select('*')
    .maybeSingle();
  if (error) throw notificationError(error, 'That notification could not be marked as read');
  return (data as NotificationRow | null) ?? null;
}

export async function markAllNotificationsRead(
  client: SupabaseClient,
  userId: string,
): Promise<number> {
  const { data, error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('read_at', null)
    .is('deleted_at', null)
    .select('id');
  if (error) throw notificationError(error, 'Your notifications could not be marked as read');
  return (data ?? []).length;
}

export async function softDeleteNotification(
  client: SupabaseClient,
  userId: string,
  id: string,
): Promise<NotificationRow | null> {
  const { data, error } = await client
    .from('notifications')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .select('*')
    .maybeSingle();
  if (error) throw notificationError(error, 'That notification could not be removed');
  return (data as NotificationRow | null) ?? null;
}

export async function markNotificationUnread(
  client: SupabaseClient,
  userId: string,
  id: string,
): Promise<NotificationRow | null> {
  const { data, error } = await client
    .from('notifications')
    .update({ read_at: null })
    .eq('id', id)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .select('*')
    .maybeSingle();
  if (error) throw notificationError(error, 'That notification could not be marked as unread');
  return (data as NotificationRow | null) ?? null;
}

export async function clearOwnNotifications(
  client: SupabaseClient,
  userId: string,
): Promise<number> {
  const { data, error } = await client
    .from('notifications')
    .update({ deleted_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('deleted_at', null)
    .select('id');
  if (error) throw notificationError(error, 'Your notifications could not be cleared');
  return (data ?? []).length;
}

// ---------------------------------------------------- recipient data helpers

export interface ProfileNameRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
}

export async function readProfileNames(userIds: string[]): Promise<Map<string, ProfileNameRow>> {
  const map = new Map<string, ProfileNameRow>();
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return map;
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('profiles')
    .select('user_id, full_name, username')
    .in('user_id', unique);
  if (error) throw notificationError(error, 'The member details could not be loaded');
  for (const row of (data ?? []) as ProfileNameRow[]) map.set(row.user_id, row);
  return map;
}

export async function readRecipientEmail(userId: string): Promise<string | null> {
  const admin = getAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data?.user?.email) return null;
  return data.user.email;
}

/** Approved owners and organisers of a community, excluding one user. */
export async function readCommunityManagers(
  communityId: string,
  excludeUserId: string,
): Promise<string[]> {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('community_memberships')
    .select('user_id')
    .eq('community_id', communityId)
    .eq('status', 'APPROVED')
    .in('role', ['OWNER', 'ORGANISER']);
  if (error) throw notificationError(error, 'The community organisers could not be read');
  return [...new Set((data ?? []).map((row) => (row as { user_id: string }).user_id))]
    .filter((id) => id !== excludeUserId);
}

/** Approved community members, excluding one user. */
export async function readCommunityMemberIds(
  communityId: string,
  excludeUserId: string,
): Promise<string[]> {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('community_memberships')
    .select('user_id')
    .eq('community_id', communityId)
    .eq('status', 'APPROVED');
  if (error) throw notificationError(error, 'The community members could not be read');
  return [...new Set((data ?? []).map((row) => (row as { user_id: string }).user_id))]
    .filter((id) => id !== excludeUserId);
}

/** Members going to an event, excluding one user. */
export async function readEventAttendeeIds(eventId: string, excludeUserId: string): Promise<string[]> {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('event_attendees')
    .select('user_id')
    .eq('event_id', eventId)
    .eq('status', 'GOING');
  if (error) throw notificationError(error, 'The event attendees could not be read');
  return [...new Set((data ?? []).map((row) => (row as { user_id: string }).user_id))]
    .filter((id) => id !== excludeUserId);
}

/** The other participant(s) of a direct conversation. */
export async function readConversationPeers(
  conversationId: string,
  excludeUserId: string,
): Promise<string[]> {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('conversation_members')
    .select('user_id')
    .eq('conversation_id', conversationId);
  if (error) throw notificationError(error, 'The conversation members could not be read');
  const peers = [...new Set((data ?? []).map((row) => (row as { user_id: string }).user_id))]
    .filter((id) => id !== excludeUserId);
  if (peers.length === 0) return peers;

  const { data: optedOut, error: settingsError } = await admin
    .from('messaging_privacy_settings')
    .select('user_id')
    .in('user_id', peers)
    .eq('allow_message_notifications', false);
  if (settingsError) {
    throw notificationError(settingsError, 'Message notification preferences could not be read');
  }
  const optedOutIds = new Set((optedOut ?? []).map((row) => (row as { user_id: string }).user_id));
  return peers.filter((id) => !optedOutIds.has(id));
}

export async function readCommunityName(communityId: string): Promise<string | null> {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('communities')
    .select('name')
    .eq('id', communityId)
    .maybeSingle();
  if (error) throw notificationError(error, 'The community could not be read');
  return (data as { name: string } | null)?.name ?? null;
}
