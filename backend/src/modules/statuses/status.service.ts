import { createUserClient, getAdminClient } from '../../config/supabase.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import { AppError } from '../../utils/AppError.js';
import { triggerStatusReaction, triggerStatusReply } from '../notifications/services/notificationTriggers.service.js';
import * as repository from './status.repository.js';
import type { SignedStatusMedia } from './status.repository.js';
import { hasValidStatusMediaSignature } from './statusMediaSignature.js';
import { inspectStoredMedia, readMp4DurationFromUrl } from './statusMediaVerify.js';
import {
  STATUS_IMAGE_MIME,
  STATUS_IMAGE_MAX_SIZE,
  STATUS_MEDIA_BUCKET,
  STATUS_MEDIA_URL_TTL_SECONDS,
  STATUS_VIDEO_MAX_DURATION_SECONDS,
  STATUS_VIDEO_MIME,
  STATUS_VIDEO_MAX_SIZE,
} from './status.types.js';
import type {
  StatusFeed,
  StatusFeedRow,
  StatusGroup,
  StatusItem,
  StatusMediaErrorCode,
  StatusMediaView,
  StatusPrivacyMember,
  StatusPrivacyView,
  StatusReactionRow,
  StatusReactionView,
  StatusReplyResult,
  StatusType,
  StatusViewerView,
} from './status.types.js';
import type {
  CreateStatusInput,
  StatusReactionInput,
  StatusReplyInput,
  UpdateStatusPrivacyInput,
} from './status.validation.js';

const DEFAULT_NAME = 'Diaspora member';

function aggregateReactions(rows: StatusReactionRow[], viewerId: string): StatusReactionView[] {
  const byType = new Map<string, StatusReactionView>();
  for (const row of rows) {
    const current = byType.get(row.reaction_type);
    if (current) {
      current.count += 1;
      current.mine = current.mine || row.user_id === viewerId;
    } else {
      byType.set(row.reaction_type, {
        reactionType: row.reaction_type,
        count: 1,
        mine: row.user_id === viewerId,
      });
    }
  }
  return [...byType.values()];
}

function readTextStyle(value: Record<string, unknown> | null | undefined): StatusItem['textStyle'] {
  if (!value || typeof value !== 'object') return {};
  const source = value as Record<string, unknown>;
  const result: StatusItem['textStyle'] = {};
  if (typeof source.textColor === 'string') result.textColor = source.textColor;
  if (typeof source.fontStyle === 'string') result.fontStyle = source.fontStyle;
  if (typeof source.textAlign === 'string') result.textAlign = source.textAlign;
  return result;
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toItem(
  row: StatusFeedRow,
  viewerId: string,
  media: SignedStatusMedia,
  reactions: StatusReactionRow[],
): StatusItem {
  const signedUrl = row.media_path ? (media.urls.get(row.media_path) ?? null) : null;
  const mediaError: StatusMediaErrorCode | null =
    row.media_path && !signedUrl ? (media.errors.get(row.media_path) ?? 'SIGN_FAILED') : null;
  return {
    id: row.status_id,
    ownerId: row.owner_id,
    statusType: row.status_type,
    content: row.content,
    caption: row.caption,
    mediaUrl: signedUrl,
    mediaBucket: row.media_path ? STATUS_MEDIA_BUCKET : null,
    mediaStoragePath: row.media_path,
    mediaUrlExpiresAt: signedUrl
      ? new Date(Date.now() + STATUS_MEDIA_URL_TTL_SECONDS * 1000).toISOString()
      : null,
    mediaError,
    mediaMimeType: row.media_mime_type,
    mediaSizeBytes: toNumber(row.media_size_bytes),
    mediaDurationSeconds: toNumber(row.media_duration_seconds),
    backgroundStyle: row.background_style,
    textStyle: readTextStyle(row.text_style),
    visibilityStatus: row.visibility_status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    isMine: row.is_mine || row.owner_id === viewerId,
    isViewed: row.is_viewed,
    viewerCount: toNumber(row.viewer_count),
    reactions: aggregateReactions(
      reactions.filter((reaction) => reaction.status_id === row.status_id),
      viewerId,
    ),
  };
}

export async function listFeed(viewer: AuthenticatedUser): Promise<StatusFeed> {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.listStatusFeedRpc(client);
  const ids = rows.map((row) => row.status_id);
  const [reactionRows, media, avatarUrls] = await Promise.all([
    repository.listStatusReactions(client, ids),
    repository.signStatusMedia(client, rows.map((row) => row.media_path)),
    repository.signStatusAvatars(client, rows.map((row) => row.avatar_path)),
  ]);

  const items = rows.map((row) => toItem(row, viewer.id, media, reactionRows));
  const myStatuses = items
    .filter((item) => item.isMine)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const groups = new Map<string, StatusGroup>();
  rows.forEach((row, index) => {
    if (row.is_mine || row.owner_id === viewer.id) return;
    const item = items[index];
    if (!item) return;
    const existing = groups.get(row.owner_id);
    const avatarUrl = row.avatar_path ? (avatarUrls.get(row.avatar_path) ?? null) : null;
    if (existing) {
      existing.items.push(item);
      existing.hasUnseen = existing.hasUnseen || !item.isViewed;
      if (new Date(item.createdAt).getTime() > new Date(existing.latestAt).getTime()) {
        existing.latestAt = item.createdAt;
      }
    } else {
      groups.set(row.owner_id, {
        owner: {
          userId: row.owner_id,
          displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
          username: row.username,
          avatarUrl,
        },
        items: [item],
        latestAt: item.createdAt,
        hasUnseen: !item.isViewed,
      });
    }
  });

  const recent = [...groups.values()]
    .map((group) => ({
      ...group,
      // Show consecutive updates from the same member oldest first.
      items: [...group.items].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      ),
    }))
    .sort((a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime());

  return {
    myStatuses,
    recent,
    unreadCount: recent.filter((group) => group.hasUnseen).length,
  };
}

async function loadRow(
  client: ReturnType<typeof createUserClient>,
  statusId: string,
): Promise<StatusFeedRow> {
  const rows = await repository.getStatusDetailRpc(client, statusId);
  const row = rows[0];
  if (!row) throw AppError.notFound('That status was not found or is no longer available');
  return row;
}

export async function getStatus(viewer: AuthenticatedUser, statusId: string): Promise<StatusItem> {
  const client = createUserClient(viewer.accessToken);
  const row = await loadRow(client, statusId);
  const [reactionRows, media] = await Promise.all([
    repository.listStatusReactions(client, [row.status_id]),
    repository.signStatusMedia(client, [row.media_path]),
  ]);
  return toItem(row, viewer.id, media, reactionRows);
}

/**
 * Returns a fresh signed URL for one status after status_can_view() and the
 * expiry check pass in get_status_detail(). The caller can use this whenever
 * a viewer opens a status or an earlier signed URL stops working.
 */
export async function getStatusMedia(
  viewer: AuthenticatedUser,
  statusId: string,
): Promise<StatusMediaView> {
  const client = createUserClient(viewer.accessToken);
  const row = await loadRow(client, statusId);
  if (!row.media_path) {
    throw AppError.badRequest('STATUS_HAS_NO_MEDIA', 'This status does not contain a photo or video');
  }
  const media = await repository.signStatusMedia(client, [row.media_path]);
  const url = media.urls.get(row.media_path);
  if (!url) {
    const code = media.errors.get(row.media_path) ?? 'SIGN_FAILED';
    if (code === 'MEDIA_NOT_FOUND') {
      throw new AppError(404, 'STATUS_MEDIA_NOT_FOUND', 'The uploaded file could not be found in storage');
    }
    if (code === 'ACCESS_DENIED') {
      throw new AppError(403, 'STATUS_MEDIA_ACCESS_DENIED', 'You are not allowed to view this status media');
    }
    if (code === 'STORAGE_UNAVAILABLE') {
      throw new AppError(503, 'STATUS_MEDIA_STORAGE_UNAVAILABLE', 'File storage cannot be reached right now. Try again');
    }
    throw new AppError(503, 'STATUS_MEDIA_LINK_FAILED', 'A secure viewing link could not be created. Try again');
  }
  return {
    statusId: row.status_id,
    statusType: row.status_type,
    mediaBucket: STATUS_MEDIA_BUCKET,
    mediaStoragePath: row.media_path,
    mediaUrl: url,
    mediaMimeType: row.media_mime_type,
    mediaDurationSeconds: toNumber(row.media_duration_seconds),
    expiresInSeconds: STATUS_MEDIA_URL_TTL_SECONDS,
    expiresAt: new Date(Date.now() + STATUS_MEDIA_URL_TTL_SECONDS * 1000).toISOString(),
  };
}

export async function publishStatus(
  viewer: AuthenticatedUser,
  input: CreateStatusInput,
): Promise<StatusItem> {
  const client = createUserClient(viewer.accessToken);
  let verifiedDuration = input.mediaDurationSeconds;

  // Idempotent retry: if this operation already created a status, return it
  // at once without repeating media checks or inserting another row.
  if (input.publishKey) {
    const existingId = await repository.findOwnStatusIdByPublishKey(
      client,
      viewer.id,
      input.publishKey,
    );
    if (existingId) return getStatus(viewer, existingId);
  }

  if (input.statusType !== 'TEXT') {
    const path = input.mediaStoragePath ?? '';
    if (!path.startsWith(`${viewer.id}/`)) {
      throw AppError.badRequest('INVALID_MEDIA', 'The uploaded file does not belong to your account');
    }
    const mimeType = input.mediaMimeType ?? '';
    const maxSize = input.statusType === 'PHOTO' ? STATUS_IMAGE_MAX_SIZE : STATUS_VIDEO_MAX_SIZE;
    const allowedMime: readonly string[] =
      input.statusType === 'PHOTO' ? STATUS_IMAGE_MIME : STATUS_VIDEO_MIME;
    if (!allowedMime.includes(mimeType) || !input.mediaSizeBytes || input.mediaSizeBytes > maxSize) {
      throw AppError.badRequest('INVALID_MEDIA', 'The selected photo or video is not valid');
    }

    // Read only the first byte range of the stored object through a short-lived
    // signed URL. This keeps the publish request fast: no full download and no
    // FFmpeg work inside the publish request.
    const inspected = await inspectStoredMedia(getAdminClient(), path);
    if (inspected.sizeBytes !== input.mediaSizeBytes || inspected.sizeBytes > maxSize) {
      throw AppError.badRequest('INVALID_MEDIA', 'The uploaded file size could not be verified');
    }
    if (!hasValidStatusMediaSignature(mimeType, inspected.head)) {
      throw AppError.badRequest('INVALID_MEDIA', 'The file type does not match its contents');
    }

    // For MP4/MOV read the real duration from the moov header with a few small
    // range requests. The client duration (already validated by the schema) is
    // kept when the container does not expose its duration cheaply.
    if (input.statusType === 'VIDEO' && (mimeType === 'video/mp4' || mimeType === 'video/quicktime')) {
      const realDuration = await readMp4DurationFromUrl(inspected.signedUrl);
      if (realDuration !== null) {
        if (realDuration > STATUS_VIDEO_MAX_DURATION_SECONDS + 0.75) {
          throw AppError.badRequest(
            'VIDEO_TOO_LONG',
            'This video is longer than 60 seconds. Trim it to 60 seconds or less before publishing',
          );
        }
        verifiedDuration = Math.min(
          Math.round(realDuration * 100) / 100,
          STATUS_VIDEO_MAX_DURATION_SECONDS,
        );
      }
    }
  }

  const row = await repository.publishStatusRpc(client, {
    statusType: input.statusType,
    ...(input.content !== undefined ? { content: input.content } : {}),
    ...(input.mediaStoragePath !== undefined ? { mediaStoragePath: input.mediaStoragePath } : {}),
    ...(input.mediaMimeType !== undefined ? { mediaMimeType: input.mediaMimeType } : {}),
    ...(input.mediaSizeBytes !== undefined ? { mediaSizeBytes: input.mediaSizeBytes } : {}),
    ...(verifiedDuration !== undefined ? { mediaDurationSeconds: verifiedDuration } : {}),
    ...(input.caption !== undefined ? { caption: input.caption } : {}),
    ...(input.backgroundStyle !== undefined ? { backgroundStyle: input.backgroundStyle } : {}),
    ...(input.textStyle !== undefined ? { textStyle: input.textStyle } : {}),
    ...(input.publishKey !== undefined ? { publishKey: input.publishKey } : {}),
  });
  return getStatus(viewer, row.id);
}

export async function deleteStatus(
  viewer: AuthenticatedUser,
  statusId: string,
): Promise<{ id: string; deleted: boolean }> {
  const client = createUserClient(viewer.accessToken);
  const deleted = await repository.deleteOwnStatusRpc(client, statusId);
  return { id: statusId, deleted: Boolean(deleted) };
}

export async function recordView(
  viewer: AuthenticatedUser,
  statusId: string,
): Promise<{ statusId: string; viewedAt: string | null }> {
  const client = createUserClient(viewer.accessToken);
  const viewedAt = await repository.recordStatusViewRpc(client, statusId);
  return { statusId, viewedAt };
}

export async function toggleReaction(
  viewer: AuthenticatedUser,
  statusId: string,
  input: StatusReactionInput,
): Promise<{ reactions: StatusReactionView[]; added: boolean }> {
  const client = createUserClient(viewer.accessToken);
  const row = await loadRow(client, statusId);
  const previous = await repository.findUserStatusReaction(client, statusId, viewer.id);
  const rows = await repository.toggleStatusReactionRpc(client, statusId, input.reactionType);
  const added = previous?.reaction_type !== input.reactionType;
  if (added && row.owner_id !== viewer.id) {
    await triggerStatusReaction({ statusId, ownerId: row.owner_id, actorId: viewer.id });
  }
  return { reactions: aggregateReactions(rows, viewer.id), added };
}

export async function getViewers(
  viewer: AuthenticatedUser,
  statusId: string,
): Promise<{ statusId: string; total: number; viewers: StatusViewerView[] }> {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.getStatusViewersRpc(client, statusId);
  const avatars = await repository.signStatusAvatars(client, rows.map((row) => row.avatar_path));
  const viewers: StatusViewerView[] = rows.map((row) => ({
    userId: row.viewer_id,
    displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
    username: row.username,
    avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
    viewedAt: row.viewed_at,
  }));
  return { statusId, total: viewers.length, viewers };
}

export async function replyToStatus(
  viewer: AuthenticatedUser,
  statusId: string,
  input: StatusReplyInput,
): Promise<StatusReplyResult> {
  const client = createUserClient(viewer.accessToken);
  const row = await loadRow(client, statusId);
  const rows = await repository.replyToStatusRpc(client, statusId, input.content);
  const reply = rows[0];
  if (!reply) {
    throw new AppError(500, 'STATUS_REPLY_FAILED', 'The reply could not be sent');
  }
  if (row.owner_id !== viewer.id) {
    await triggerStatusReply({
      statusId,
      ownerId: row.owner_id,
      actorId: viewer.id,
      replyId: reply.reply_id,
      conversationId: reply.conversation_id,
    });
  }
  return {
    replyId: reply.reply_id,
    conversationId: reply.conversation_id,
    messageId: reply.message_id,
    createdAt: reply.created_at,
  };
}

async function enrichPrivacy(
  viewer: AuthenticatedUser,
  base: StatusPrivacyView,
): Promise<StatusPrivacyView> {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.readProfileSummaries([
    ...base.allowedUserIds,
    ...base.excludedUserIds,
  ]);
  const avatars = await repository.signStatusAvatars(client, rows.map((row) => row.avatar_path));
  const members = new Map<string, StatusPrivacyMember>();
  for (const row of rows) {
    members.set(row.user_id, {
      userId: row.user_id,
      displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
      username: row.username,
      avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
    });
  }
  const pick = (ids: string[]): StatusPrivacyMember[] =>
    ids.map(
      (id) => members.get(id) ?? {
        userId: id,
        displayName: DEFAULT_NAME,
        username: null,
        avatarUrl: null,
      },
    );
  return {
    ...base,
    allowedMembers: pick(base.allowedUserIds),
    excludedMembers: pick(base.excludedUserIds),
  };
}

export async function getPrivacy(viewer: AuthenticatedUser): Promise<StatusPrivacyView> {
  const client = createUserClient(viewer.accessToken);
  return enrichPrivacy(viewer, await repository.getMyStatusPrivacyRpc(client));
}

export async function updatePrivacy(
  viewer: AuthenticatedUser,
  input: UpdateStatusPrivacyInput,
): Promise<StatusPrivacyView> {
  const client = createUserClient(viewer.accessToken);
  const saved = await repository.updateStatusPrivacyRpc(client, {
    visibilityStatus: input.visibilityStatus,
    ...(input.allowedUserIds !== undefined ? { allowedUserIds: input.allowedUserIds } : {}),
    ...(input.excludedUserIds !== undefined ? { excludedUserIds: input.excludedUserIds } : {}),
  });
  return enrichPrivacy(viewer, saved);
}

export async function getUnreadCount(viewer: AuthenticatedUser): Promise<number> {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.listStatusFeedRpc(client);
  const unseenOwners = new Set<string>();
  for (const row of rows) {
    if (!row.is_mine && row.owner_id !== viewer.id && !row.is_viewed) {
      unseenOwners.add(row.owner_id);
    }
  }
  return unseenOwners.size;
}

export interface StatusReadinessCheck {
  key: 'auth' | 'database' | 'functions' | 'storage';
  ok: boolean;
  message: string;
}

export interface StatusReadiness {
  ready: boolean;
  checks: StatusReadinessCheck[];
}

/**
 * Used by the Try Again action. Checks the authenticated session, the status
 * tables, the status SQL functions and the media bucket, then reports each
 * result separately so the interface can show the real failure.
 */
export async function checkReadiness(viewer: AuthenticatedUser): Promise<StatusReadiness> {
  const client = createUserClient(viewer.accessToken);
  const checks: StatusReadinessCheck[] = [
    { key: 'auth', ok: true, message: 'Signed in' },
  ];

  const tableProbe = await client.from('statuses').select('id').limit(1);
  if (tableProbe.error) {
    const mapped = repository.statusError(tableProbe.error, 'Status tables could not be reached');
    checks.push({ key: 'database', ok: false, message: mapped.message });
  } else {
    checks.push({ key: 'database', ok: true, message: 'Status tables are available' });
  }

  const functionProbe = await client.rpc('status_can_view', {
    p_status: '00000000-0000-0000-0000-000000000000',
  });
  if (functionProbe.error) {
    const mapped = repository.statusError(
      functionProbe.error,
      'Status functions could not be reached',
      'status_can_view',
    );
    checks.push({ key: 'functions', ok: false, message: mapped.message });
  } else {
    checks.push({ key: 'functions', ok: true, message: 'Status functions are available' });
  }

  const storage = await repository.checkStatusStorageBucket();
  checks.push({
    key: 'storage',
    ok: storage.ok,
    message: storage.message ?? 'Status media storage is available',
  });

  return { ready: checks.every((check) => check.ok), checks };
}

export function isStatusType(value: string): value is StatusType {
  return value === 'TEXT' || value === 'PHOTO' || value === 'VIDEO';
}
