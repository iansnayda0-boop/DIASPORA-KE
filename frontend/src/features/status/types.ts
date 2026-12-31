export type StatusType = 'TEXT' | 'PHOTO' | 'VIDEO';
export type StatusVisibility =
  | 'ALL_ELIGIBLE'
  | 'CONNECTIONS'
  | 'SELECTED'
  | 'EXCEPT_SELECTED';

export interface StatusReactionView {
  reactionType: string;
  count: number;
  mine: boolean;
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
  mediaBucket?: string | null;
  mediaStoragePath?: string | null;
  mediaUrlExpiresAt?: string | null;
  mediaError?: StatusMediaErrorCode | null;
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

export interface StatusOwnerView {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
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

export interface StatusViewerView {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  viewedAt: string;
}

export interface StatusViewersResult {
  statusId: string;
  total: number;
  viewers: StatusViewerView[];
}

export interface StatusReplyResult {
  replyId: string;
  conversationId: string;
  messageId: string;
  createdAt: string;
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

export interface StatusTextStyle {
  textColor?: 'white' | 'cream' | 'gold' | 'ink';
  fontStyle?: 'sans' | 'serif' | 'mono';
  textAlign?: 'left' | 'center' | 'right';
}

export interface CreateStatusInput {
  statusType: StatusType;
  content?: string;
  caption?: string;
  mediaStoragePath?: string;
  mediaMimeType?: string;
  mediaSizeBytes?: number;
  mediaDurationSeconds?: number;
  backgroundStyle?: string;
  textStyle?: StatusTextStyle;
  /** Operation id. Retries with the same key return the same status. */
  publishKey?: string;
}

export const STATUS_TEXT_MAX_LENGTH = 700;
export const STATUS_CAPTION_MAX_LENGTH = 300;
export const STATUS_IMAGE_MAX_SIZE = 10 * 1024 * 1024;
export const STATUS_VIDEO_MAX_SIZE = 50 * 1024 * 1024;
export const STATUS_VIDEO_MAX_DURATION_SECONDS = 60;
export const STATUS_MEDIA_BUCKET = 'diaspora-status-media';
export const STATUS_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const STATUS_VIDEO_MIME = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const STATUS_REACTION_EMOJI = ['❤️', '😊', '😂', '🔥', '🎉', '👍'] as const;

export type StatusComposerMode = 'text' | 'photo' | 'video';
