export type ConversationStatus = 'ACTIVE' | 'ARCHIVED';

export interface ConversationPerson {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  isVerified: boolean;
  isOnline: boolean;
  lastSeenAt: string | null;
}

export interface ConversationSummary {
  id: string;
  participant: ConversationPerson;
  status: ConversationStatus;
  createdAt: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  unreadCount: number;
  isArchived: boolean;
  isFavourite: boolean;
  canSend: boolean;
  canAttach: boolean;
  sendBlockedReason?: string | null;
}

export interface ConversationPage {
  items: ConversationSummary[];
  pagination: { page: number; limit: number; hasMore: boolean };
}

export interface MessageAttachmentView {
  id: string;
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  url: string | null;
}

export interface MessageReactionView {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface MessageView {
  id: string;
  senderId: string;
  content: string | null;
  isDeleted: boolean;
  createdAt: string;
  deletedAt: string | null;
  isMine: boolean;
  replyToMessageId: string | null;
  editedAt: string | null;
  isRead: boolean;
  attachments?: MessageAttachmentView[];
  reactions?: MessageReactionView[];
}

export interface MessagePage {
  items: MessageView[];
  hasMore: boolean;
  nextCursor: { before: string; beforeId: string } | null;
  reactionLoadError: string | null;
}

export interface MessageReactionGroup {
  messageId: string;
  reactions: MessageReactionView[];
}

export interface MessageReadRow {
  userId: string;
  readAt: string;
}

export interface MessagingPrivacyView {
  userId: string;
  whoCanMessage: 'ALL_ELIGIBLE' | 'VERIFIED_ONLY' | 'CONNECTIONS_ONLY' | 'NOBODY';
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  enableReadReceipts: boolean;
  allowAttachments: boolean;
  allowMessageNotifications: boolean;
}

export interface VerifiedMemberDiscovery {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  bio: string | null;
  isOnline: boolean;
  lastSeenAt: string | null;
}

export interface VerifiedMemberPage {
  items: VerifiedMemberDiscovery[];
  pagination: { page: number; limit: number; hasMore: boolean };
}

export const MESSAGE_REACTION_EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏', '😠'] as const;
export const MESSAGE_MAX_LENGTH = 4000;
export const ATTACHMENT_MAX_SIZE = 10 * 1024 * 1024;
export const ATTACHMENT_ALLOWED_MIME = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/pdf', 'text/plain', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;
