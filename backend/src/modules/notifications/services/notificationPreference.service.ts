import { createUserClient, getAdminClient } from '../../../config/supabase.js';
import { AppError } from '../../../utils/AppError.js';
import { mapPhaseError } from '../../../utils/supabaseErrors.js';
import type { AuthenticatedUser } from '../../../types/auth.js';
import type {
  NotificationCategory,
  NotificationPreferenceRow,
  NotificationPreferencesView,
  NotificationType,
} from '../notification.types.js';

const NOT_READY = 'The notification tables are not set up on the server yet';

function preferenceError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage: string,
): AppError {
  return mapPhaseError(
    error,
    NOT_READY,
    new AppError(500, 'NOTIFICATION_STORE_ERROR', fallbackMessage),
  );
}

export const DEFAULT_PREFERENCES: Omit<NotificationPreferenceRow, 'user_id' | 'updated_at'> = {
  in_app_enabled: true,
  email_enabled: true,
  connections: true,
  communities: true,
  events: true,
  messages: true,
  statuses: true,
  moderation: true,
  system: true,
};

export const ALWAYS_ON_CATEGORIES: NotificationCategory[] = ['ACCOUNT'];

/** Categories the user can switch off. ACCOUNT is always delivered. */
export function isCategoryEnabledByPreference(
  preferences: Pick<NotificationPreferenceRow, 'connections' | 'communities' | 'events' | 'messages' | 'moderation' | 'system' | 'statuses'>,
  category: NotificationCategory,
  type?: NotificationType,
): boolean {
  if (type === 'STATUS_REACTION' || type === 'STATUS_REPLY') {
    return preferences.statuses;
  }
  switch (category) {
    case 'CONNECTIONS':
      return preferences.connections;
    case 'COMMUNITIES':
      return preferences.communities;
    case 'EVENTS':
      return preferences.events;
    case 'MESSAGING':
      return preferences.messages;
    case 'MODERATION':
      return preferences.moderation;
    case 'SYSTEM':
      return preferences.system;
    case 'ACCOUNT':
      return true;
  }
}

export function toPreferencesView(row: NotificationPreferenceRow | null): NotificationPreferencesView {
  const source = row ?? {
    user_id: '',
    ...DEFAULT_PREFERENCES,
    updated_at: '',
  };
  return {
    inAppEnabled: source.in_app_enabled,
    emailEnabled: source.email_enabled,
    connections: source.connections,
    communities: source.communities,
    events: source.events,
    messages: source.messages,
    statuses: source.statuses,
    moderation: source.moderation,
    system: source.system,
    alwaysOnCategories: ALWAYS_ON_CATEGORIES,
    updatedAt: row?.updated_at || null,
  };
}

/** Reads a user's own preferences through the user-scoped client (RLS applies). */
export async function readOwnPreferences(
  viewer: AuthenticatedUser,
): Promise<NotificationPreferencesView> {
  const client = createUserClient(viewer.accessToken);
  const { data, error } = await client
    .from('notification_preferences')
    .select('*')
    .eq('user_id', viewer.id)
    .maybeSingle();
  if (error) throw preferenceError(error, 'Your notification preferences could not be loaded');
  return toPreferencesView((data as NotificationPreferenceRow | null) ?? null);
}

export interface PreferencePatch {
  inAppEnabled?: boolean;
  emailEnabled?: boolean;
  connections?: boolean;
  communities?: boolean;
  events?: boolean;
  messages?: boolean;
  statuses?: boolean;
  moderation?: boolean;
  system?: boolean;
}

/** Updates only the authenticated user's row. Column and RLS checks apply. */
export async function updateOwnPreferences(
  viewer: AuthenticatedUser,
  patch: PreferencePatch,
): Promise<NotificationPreferencesView> {
  const client = createUserClient(viewer.accessToken);
  const now = new Date().toISOString();

  // Read first so an update keeps existing values, and an insert starts from
  // the defaults plus the patch.
  const existing = await client
    .from('notification_preferences')
    .select('*')
    .eq('user_id', viewer.id)
    .maybeSingle();
  if (existing.error) throw preferenceError(existing.error, 'Your notification preferences could not be saved');

  const row: Record<string, unknown> = {
    user_id: viewer.id,
    ...DEFAULT_PREFERENCES,
    ...((existing.data as NotificationPreferenceRow | null) ?? {}),
    updated_at: now,
  };

  const mapping: Record<keyof PreferencePatch, keyof NotificationPreferenceRow> = {
    inAppEnabled: 'in_app_enabled',
    emailEnabled: 'email_enabled',
    connections: 'connections',
    communities: 'communities',
    events: 'events',
    messages: 'messages',
    statuses: 'statuses',
    moderation: 'moderation',
    system: 'system',
  };
  for (const [key, column] of Object.entries(mapping) as [keyof PreferencePatch, keyof NotificationPreferenceRow][]) {
    const value = patch[key];
    if (value !== undefined) row[column] = value;
  }

  const { data, error } = await client
    .from('notification_preferences')
    .upsert(row, { onConflict: 'user_id' })
    .select('*')
    .single();
  if (error) throw preferenceError(error, 'Your notification preferences could not be saved');
  return toPreferencesView(data as NotificationPreferenceRow);
}

/**
 * Channel check for one recipient and category. ACCOUNT ignores channel and
 * category preferences so account-protection messages cannot be silently off.
 */
export async function channelDecision(
  recipientId: string,
  category: NotificationCategory,
  type?: NotificationType,
): Promise<{ inApp: boolean; email: boolean }> {
  if (category === 'ACCOUNT') return { inApp: true, email: true };

  const admin = getAdminClient();
  const { data, error } = await admin
    .from('notification_preferences')
    .select('*')
    .eq('user_id', recipientId)
    .maybeSingle();
  if (error) throw error;

  const prefs = (data as NotificationPreferenceRow | null) ?? {
    user_id: recipientId,
    ...DEFAULT_PREFERENCES,
    updated_at: '',
  };
  if (!isCategoryEnabledByPreference(prefs, category, type)) {
    return { inApp: false, email: false };
  }
  return { inApp: prefs.in_app_enabled, email: prefs.email_enabled };
}
