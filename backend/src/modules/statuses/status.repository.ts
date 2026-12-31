import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError, messageCode, signPaths } from '../../utils/supabaseErrors.js';
import type {
  StatusFeedRow,
  StatusMediaErrorCode,
  StatusPrivacyView,
  StatusReactionRow,
  StatusRow,
  StatusViewerRow,
  StatusVisibility,
} from './status.types.js';
import { STATUS_MEDIA_BUCKET, STATUS_MEDIA_URL_TTL_SECONDS } from './status.types.js';

const NOT_READY =
  'Status updates are not set up yet. An administrator must apply migrations 0050 and 0051, then reload the database schema cache.';

function logStatusDiagnostic(error: { code?: string; message?: string; details?: string | null }): void {
  if (process.env.NODE_ENV === 'production') return;
  console.error('[status] database error', {
    code: error.code,
    message: error.message,
    details: error.details,
  });
}

/**
 * Maps a status database error to an accurate message. A missing table, a
 * missing column, a missing function, a permission problem, an authentication
 * problem and a connection problem are reported separately so the interface
 * does not show one misleading setup message for every failure.
 */
export function statusError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage = 'The status request could not be completed',
  rpcName?: string,
): AppError {
  const fallback = new AppError(500, 'STATUS_STORE_ERROR', fallbackMessage);
  if (!error) return fallback;

  // A message raised on purpose by one of the status SQL functions.
  if (messageCode(error.message)) return mapPhaseError(error, NOT_READY, fallback);

  const text = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  logStatusDiagnostic(error);

  if (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    text.includes('could not find the table') ||
    text.includes('relation') && text.includes('does not exist')
  ) {
    return new AppError(503, 'STATUS_SCHEMA_MISSING', NOT_READY);
  }
  if (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    (text.includes('could not find the') && text.includes('column'))
  ) {
    return new AppError(
      503,
      'STATUS_SCHEMA_OUTDATED',
      'The status database is missing a required column. An administrator must apply the latest status migration.',
    );
  }
  if (error.code === 'PGRST202' || (text.includes('schema cache') && text.includes('function'))) {
    return new AppError(
      503,
      'STATUS_RPC_UNRESOLVED',
      `Supabase could not resolve${rpcName ? ` the ${rpcName} RPC` : ' a status RPC'} for this request. Verify its function name, argument signature and public API schema on this project; reload the schema cache after correcting them.`,
    );
  }
  if (
    error.code === '42883' ||
    (text.includes('function') && text.includes('does not exist'))
  ) {
    return new AppError(
      503,
      'STATUS_FUNCTIONS_MISSING',
      'The status database function is missing. Verify migrations 0050 and 0051 were applied to this Supabase project, then reload the database schema cache.',
    );
  }
  if (error.code === '42501' || text.includes('permission denied')) {
    return new AppError(
      403,
      'STATUS_PERMISSION_DENIED',
      'You do not have permission to use status updates. Check your account verification and try again.',
    );
  }
  if (
    error.code === 'PGRST301' ||
    error.code === '401' ||
    text.includes('jwt') ||
    text.includes('invalid claim') ||
    text.includes('not authenticated')
  ) {
    return new AppError(401, 'AUTH_SESSION_INVALID', 'Your session has ended. Log in and try again.');
  }
  if (
    error.code === 'PGRST002' ||
    text.includes('schema cache') ||
    text.includes('fetch failed') ||
    text.includes('econnrefused') ||
    text.includes('enotfound') ||
    text.includes('timeout') ||
    text.includes('network')
  ) {
    return new AppError(
      503,
      'STATUS_SERVICE_UNAVAILABLE',
      'The status service cannot be reached right now. Check your connection and try again.',
    );
  }
  return mapPhaseError(error, NOT_READY, fallback);
}

async function callRpc<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  fallbackMessage: string,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw statusError(error, fallbackMessage, fn);
  return data as T;
}

function toPrivacyView(value: unknown): StatusPrivacyView {
  const source = (value ?? {}) as {
    visibilityStatus?: unknown;
    allowedUserIds?: unknown;
    excludedUserIds?: unknown;
  };
  const visibility = typeof source.visibilityStatus === 'string'
    ? (source.visibilityStatus as StatusVisibility)
    : 'ALL_ELIGIBLE';
  return {
    visibilityStatus: visibility,
    allowedUserIds: Array.isArray(source.allowedUserIds)
      ? source.allowedUserIds.filter((item): item is string => typeof item === 'string')
      : [],
    excludedUserIds: Array.isArray(source.excludedUserIds)
      ? source.excludedUserIds.filter((item): item is string => typeof item === 'string')
      : [],
    allowedMembers: [],
    excludedMembers: [],
  };
}

export function listStatusFeedRpc(client: SupabaseClient): Promise<StatusFeedRow[]> {
  return callRpc<StatusFeedRow[]>(client, 'list_status_feed', {}, 'Your status feed could not be loaded');
}

export function getStatusDetailRpc(client: SupabaseClient, statusId: string): Promise<StatusFeedRow[]> {
  return callRpc<StatusFeedRow[]>(
    client,
    'get_status_detail',
    { p_status: statusId },
    'That status could not be loaded',
  );
}

export function publishStatusRpc(
  client: SupabaseClient,
  input: {
    statusType: string;
    content?: string;
    mediaStoragePath?: string;
    mediaMimeType?: string;
    mediaSizeBytes?: number;
    mediaDurationSeconds?: number;
    caption?: string;
    backgroundStyle?: string;
    textStyle?: Record<string, unknown>;
    publishKey?: string;
  },
): Promise<StatusRow> {
  return callRpc<StatusRow>(
    client,
    'publish_status',
    {
      p_status_type: input.statusType,
      p_content: input.content ?? null,
      p_media_path: input.mediaStoragePath ?? null,
      p_media_mime_type: input.mediaMimeType ?? null,
      p_media_size_bytes: input.mediaSizeBytes ?? null,
      p_media_duration_seconds: input.mediaDurationSeconds ?? null,
      p_caption: input.caption ?? null,
      p_background_style: input.backgroundStyle ?? 'forest',
      p_text_style: input.textStyle ?? {},
      p_publish_key: input.publishKey ?? null,
    },
    'The status could not be published',
  );
}

/**
 * Finds a live status that was already published with this operation id. A
 * retry after a network timeout uses this to return the existing status
 * instead of repeating media checks and creating a duplicate.
 */
export async function findOwnStatusIdByPublishKey(
  client: SupabaseClient,
  userId: string,
  publishKey: string,
): Promise<string | null> {
  const { data, error } = await client
    .from('statuses')
    .select('id')
    .eq('user_id', userId)
    .eq('publish_key', publishKey)
    .maybeSingle();
  if (error) {
    throw statusError(error, 'Your publishing operation could not be checked', 'publish_status');
  }
  const row = data as { id?: string } | null;
  return row?.id ?? null;
}

export function deleteOwnStatusRpc(client: SupabaseClient, statusId: string): Promise<boolean> {
  return callRpc<boolean>(
    client,
    'delete_own_status',
    { p_status: statusId },
    'The status could not be removed',
  );
}

export function recordStatusViewRpc(client: SupabaseClient, statusId: string): Promise<string | null> {
  return callRpc<string | null>(
    client,
    'record_status_view',
    { p_status: statusId },
    'The view could not be recorded',
  );
}

export function toggleStatusReactionRpc(
  client: SupabaseClient,
  statusId: string,
  reactionType: string,
): Promise<StatusReactionRow[]> {
  return callRpc<StatusReactionRow[]>(
    client,
    'toggle_status_reaction',
    { p_status: statusId, p_reaction: reactionType },
    'The reaction could not be updated',
  );
}

export function getStatusViewersRpc(
  client: SupabaseClient,
  statusId: string,
): Promise<StatusViewerRow[]> {
  return callRpc<StatusViewerRow[]>(
    client,
    'get_status_viewers',
    { p_status: statusId },
    'The status viewers could not be loaded',
  );
}

export function replyToStatusRpc(
  client: SupabaseClient,
  statusId: string,
  content: string,
): Promise<{ reply_id: string; conversation_id: string; message_id: string; created_at: string }[]> {
  return callRpc(
    client,
    'reply_to_status',
    { p_status: statusId, p_content: content },
    'The reply could not be sent',
  );
}

export async function getMyStatusPrivacyRpc(client: SupabaseClient): Promise<StatusPrivacyView> {
  const value = await callRpc<unknown>(client, 'get_my_status_privacy', {}, 'Your status privacy could not be loaded');
  return toPrivacyView(value);
}

export async function updateStatusPrivacyRpc(
  client: SupabaseClient,
  input: { visibilityStatus: string; allowedUserIds?: string[]; excludedUserIds?: string[] },
): Promise<StatusPrivacyView> {
  const value = await callRpc<unknown>(
    client,
    'update_status_privacy',
    {
      p_visibility: input.visibilityStatus,
      p_allowed: input.allowedUserIds ?? [],
      p_excluded: input.excludedUserIds ?? [],
    },
    'Your status privacy could not be saved',
  );
  return toPrivacyView(value);
}

export async function listStatusReactions(
  client: SupabaseClient,
  statusIds: string[],
): Promise<StatusReactionRow[]> {
  if (statusIds.length === 0) return [];
  const { data, error } = await client
    .from('status_reactions')
    .select('id, status_id, user_id, reaction_type, created_at')
    .in('status_id', statusIds);
  if (error) throw statusError(error, 'Status reactions could not be loaded');
  return (data ?? []) as StatusReactionRow[];
}

export async function findUserStatusReaction(
  client: SupabaseClient,
  statusId: string,
  userId: string,
): Promise<StatusReactionRow | null> {
  const { data, error } = await client
    .from('status_reactions')
    .select('id, status_id, user_id, reaction_type, created_at')
    .eq('status_id', statusId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw statusError(error, 'The reaction could not be checked');
  return (data as StatusReactionRow | null) ?? null;
}

export interface SignedStatusMedia {
  urls: Map<string, string>;
  errors: Map<string, StatusMediaErrorCode>;
}

/** Turns a storage signing error into a safe, specific error code. */
export function classifyStatusMediaSignError(message: string | undefined | null): StatusMediaErrorCode {
  const text = (message ?? '').toLowerCase();
  if (text.includes('not found') || text.includes('does not exist') || text.includes('404')) {
    return 'MEDIA_NOT_FOUND';
  }
  if (
    text.includes('permission') ||
    text.includes('not authorized') ||
    text.includes('unauthorized') ||
    text.includes('row-level') ||
    text.includes('denied') ||
    text.includes('403')
  ) {
    return 'ACCESS_DENIED';
  }
  if (
    text.includes('network') ||
    text.includes('fetch') ||
    text.includes('timeout') ||
    text.includes('unavailable') ||
    text.includes('econn') ||
    text.includes('enotfound')
  ) {
    return 'STORAGE_UNAVAILABLE';
  }
  return 'SIGN_FAILED';
}

async function signWithClient(
  client: SupabaseClient,
  paths: string[],
): Promise<SignedStatusMedia> {
  const urls = new Map<string, string>();
  const errors = new Map<string, StatusMediaErrorCode>();
  if (paths.length === 0) return { urls, errors };

  try {
    const { data, error } = await client.storage
      .from(STATUS_MEDIA_BUCKET)
      .createSignedUrls(paths, STATUS_MEDIA_URL_TTL_SECONDS);
    if (error || !data) {
      const code = classifyStatusMediaSignError(error?.message);
      for (const path of paths) errors.set(path, code);
      return { urls, errors };
    }
    for (const item of data) {
      const path = item.path;
      if (!path) continue;
      if (item.signedUrl) {
        urls.set(path, item.signedUrl);
        errors.delete(path);
      } else {
        errors.set(path, classifyStatusMediaSignError(item.error));
      }
    }
    for (const path of paths) {
      if (!urls.has(path) && !errors.has(path)) errors.set(path, 'SIGN_FAILED');
    }
  } catch (caught) {
    console.error('[status] signed media request failed', {
      message: caught instanceof Error ? caught.message : String(caught),
    });
    for (const path of paths) errors.set(path, 'STORAGE_UNAVAILABLE');
  }
  return { urls, errors };
}

/**
 * Creates short-lived signed URLs for status media. Callers pass only paths
 * from rows that already passed status_can_view() through the feed or detail
 * SQL functions. User-scoped signing is tried first so storage RLS stays in
 * force. If that fails, the server signs only the already-authorized paths
 * with the service-role client so an outdated storage policy does not hide
 * valid media. The service-role key never leaves the server.
 */
export async function signStatusMedia(
  client: SupabaseClient,
  paths: (string | null)[],
): Promise<SignedStatusMedia> {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  const primary = await signWithClient(client, unique);
  const unresolved = unique.filter((path) => !primary.urls.has(path));
  if (unresolved.length === 0) return primary;

  try {
    const fallback = await signWithClient(getAdminClient(), unresolved);
    for (const [path, url] of fallback.urls) {
      primary.urls.set(path, url);
      primary.errors.delete(path);
    }
    for (const [path, code] of fallback.errors) {
      if (!primary.urls.has(path) && !primary.errors.has(path)) primary.errors.set(path, code);
    }
    if (fallback.urls.size > 0) {
      console.warn('[status] user-scoped media signing failed; signed authorized paths on the server', {
        signed: fallback.urls.size,
        failed: unresolved.length - fallback.urls.size,
      });
    }
  } catch (caught) {
    console.error('[status] server media signing unavailable', {
      message: caught instanceof Error ? caught.message : String(caught),
    });
  }

  for (const path of unique) {
    if (!primary.urls.has(path) && !primary.errors.has(path)) primary.errors.set(path, 'SIGN_FAILED');
  }
  return primary;
}

export function signStatusAvatars(
  client: SupabaseClient,
  paths: (string | null)[],
): Promise<Map<string, string>> {
  return signPaths(client, 'profile-avatars', paths, 60 * 60);
}

export async function checkStatusStorageBucket(): Promise<{ ok: boolean; message?: string }> {
  try {
    const { error } = await getAdminClient().storage.getBucket(STATUS_MEDIA_BUCKET);
    if (error) {
      const missing = /not found|does not exist/i.test(error.message ?? '');
      return {
        ok: false,
        message: missing
          ? 'Status media storage is not set up yet. An administrator must apply migration 0050.'
          : 'Status media storage could not be reached right now. Try again.',
      };
    }
    return { ok: true };
  } catch (caught) {
    console.error('[status] storage check failed', {
      message: caught instanceof Error ? caught.message : String(caught),
    });
    return { ok: false, message: 'Status media storage could not be reached right now. Try again.' };
  }
}

/** Minimal member cards for the privacy selection lists. */
export async function readProfileSummaries(userIds: string[]): Promise<{
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
}[]> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return [];
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('profiles')
    .select('user_id, full_name, username, avatar_path')
    .in('user_id', unique);
  if (error) {
    throw mapPhaseError(error, NOT_READY, new AppError(500, 'STATUS_STORE_ERROR', 'Member details could not be loaded'));
  }
  return (data ?? []) as {
    user_id: string;
    full_name: string | null;
    username: string | null;
    avatar_path: string | null;
  }[];
}
