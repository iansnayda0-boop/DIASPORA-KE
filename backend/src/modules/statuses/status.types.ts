export type StatusType = 'TEXT' | 'PHOTO' | 'VIDEO';
export type StatusVisibility =
  | 'ALL_ELIGIBLE'
  | 'CONNECTIONS'
  | 'SELECTED'
  | 'EXCEPT_SELECTED';

export interface StatusFeedRow {
  status_id: string;
  owner_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  status_type: StatusType;
  content: string | null;
  caption: string | null;
  media_path: string | null;
  media_mime_type: string | null;
  media_size_bytes: number | string | null;
  media_duration_seconds: number | string | null;
  background_style: string;
  text_style: Record<string, unknown> | null;
  visibility_status: StatusVisibility;
  created_at: string;
  expires_at: string;
  is_mine: boolean;
  is_viewed: boolean;
  viewer_count: number | string | null;
  reaction_count: number | string;
}

export interface StatusRow {
  id: string;
  user_id: string;
  status_type: StatusType;
  content: string | null;
  media_path: string | null;
  media_mime_type: string | null;
  media_size_bytes: number | string | null;
  media_duration_seconds: number | string | null;
  caption: string | null;
  background_style: string;
  text_style: Record<string, unknown>;
  visibility_status: StatusVisibility;
  created_at: string;
  expires_at: string;
  updated_at: string;
}

export interface StatusReactionRow {
  id: string;
  status_id: string;
  user_id: string;
  reaction_type: string;
  created_at: string;
}

export interface StatusReactionView {
  reactionType: string;
  count: number;
  mine: boolean;
}

export interface StatusViewerRow {
  viewer_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  viewed_at: string;
}

export interface StatusViewerView {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  viewedAt: string;
}

export interface StatusOwnerView {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export type StatusMediaErrorCode =
  | 'MEDIA_NOT_FOUND'
  | 'ACCESS_DENIED'
  | 'STORAGE_UNAVAILABLE'
  | 'SIGN_FAILED';

export interface StatusMediaView {
  statusId: string;
  statusType: StatusType;
  mediaBucket: string;
  mediaStoragePath: string;
  mediaUrl: string;
  mediaMimeType: string | null;
  mediaDurationSeconds: number | null;
  expiresInSeconds: number;
  expiresAt: string;
}

export interface StatusItem {
  id: string;
  ownerId: string;
  statusType: StatusType;
  content: string | null;
  caption: string | null;
  mediaUrl: string | null;
  /** Permanent storage reference. Never an expiring signed URL. */
  mediaBucket: string | null;
  mediaStoragePath: string | null;
  mediaUrlExpiresAt: string | null;
  mediaError: StatusMediaErrorCode | null;
  mediaMimeType: string | null;
  mediaSizeBytes: number | null;
  mediaDurationSeconds: number | null;
  backgroundStyle: string;
  textStyle: {
    textColor?: string;
    fontStyle?: string;
    textAlign?: string;
  };
  visibilityStatus: StatusVisibility;
  createdAt: string;
  expiresAt: string;
  isMine: boolean;
  isViewed: boolean;
  viewerCount: number | null;
  reactions: StatusReactionView[];
}

export interface StatusGroup {
  owner: StatusOwnerView;
  items: StatusItem[];
  latestAt: string;
  hasUnseen: boolean;
}

export interface StatusFeed {
  myStatuses: StatusItem[];
  recent: StatusGroup[];
  unreadCount: number;
}

export interface StatusPrivacyMember {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface StatusPrivacyView {
  visibilityStatus: StatusVisibility;
  allowedUserIds: string[];
  excludedUserIds: string[];
  allowedMembers: StatusPrivacyMember[];
  excludedMembers: StatusPrivacyMember[];
}

export interface StatusReplyResult {
  replyId: string;
  conversationId: string;
  messageId: string;
  createdAt: string;
}

export const STATUS_TEXT_MAX_LENGTH = 700;
export const STATUS_CAPTION_MAX_LENGTH = 300;
export const STATUS_IMAGE_MAX_SIZE = 10 * 1024 * 1024;
export const STATUS_VIDEO_MAX_SIZE = 50 * 1024 * 1024;
export const STATUS_VIDEO_MAX_DURATION_SECONDS = 60;
export const STATUS_LIFETIME_HOURS = 24;
export const STATUS_RATE_LIMIT = { windowMs: 60_000, max: 10 };
export const STATUS_MEDIA_BUCKET = 'diaspora-status-media';
export const STATUS_MEDIA_URL_TTL_SECONDS = 60 * 60;
export const STATUS_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const STATUS_VIDEO_MIME = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const STATUS_MEDIA_MIME = [...STATUS_IMAGE_MIME, ...STATUS_VIDEO_MIME] as const;
export const STATUS_REACTION_EMOJI = ['❤️', '😊', '😂', '🔥', '🎉', '👍'] as const;
export type StatusVideoJobKind = 'convert' | 'trim';
export type StatusVideoJobStatus = 'queued' | 'processing' | 'succeeded' | 'failed' | 'cancelled';

export interface StatusVideoJobRow {
  id: string;
  user_id: string;
  kind: StatusVideoJobKind;
  status: StatusVideoJobStatus;
  source_path: string;
  source_mime_type: string | null;
  source_size_bytes: number | string | null;
  trim_start: number | string | null;
  trim_end: number | string | null;
  delete_source_after: boolean;
  result_path: string | null;
  result_mime_type: string | null;
  result_size_bytes: number | string | null;
  result_duration_seconds: number | string | null;
  result_width: number | null;
  result_height: number | null;
  error_code: string | null;
  error_message: string | null;
  progress: number;
  attempts: number;
  created_at: string;
  updated_at: string;
  expires_at: string;
}

export interface StatusVideoJobView {
  id: string;
  kind: StatusVideoJobKind;
  status: StatusVideoJobStatus;
  progress: number;
  createdAt: string;
  updatedAt: string;
  error: { code: string; message: string } | null;
  result: {
    path: string;
    mimeType: string;
    sizeBytes: number;
    durationSeconds: number;
    width: number | null;
    height: number | null;
    url: string | null;
    urlExpiresAt: string | null;
  } | null;
}
export const STATUS_VISIBILITY_VALUES = [
  'ALL_ELIGIBLE',
  'CONNECTIONS',
  'SELECTED',
  'EXCEPT_SELECTED',
] as const;
export const STATUS_BACKGROUND_STYLES = [
  'forest',
  'emerald',
  'gold',
  'sunset',
  'ocean',
  'rose',
  'midnight',
  'sand',
] as const;
