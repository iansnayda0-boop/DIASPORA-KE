export type ConversationStatus = 'ACTIVE' | 'ARCHIVED';
export type MessageType = 'TEXT' | 'IMAGE' | 'FILE' | 'SYSTEM';

export interface ConversationRow {
  id: string;
  conversation_type: 'DIRECT';
  status: ConversationStatus;
  pair_low: string;
  pair_high: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  message_type: MessageType;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
  reply_to_message_id: string | null;
  edited_at: string | null;
}

/** Row shape returned by list_conversations(). */
export interface ConversationListRow {
  conversation_id: string;
  other_user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  status: ConversationStatus;
  last_message_at: string | null;
  last_message_preview: string | null;
  unread_count: number | string;
  is_archived: boolean;
  can_send: boolean;
  can_attach: boolean;
  created_at: string;
  other_is_verified: boolean;
  is_online: boolean;
  last_seen_at: string | null;
  is_favourite: boolean;
  send_blocked_reason: string | null;
}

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
  sendBlockedReason: string | null;
}

export interface ConversationDetail extends ConversationSummary {}

export interface MessageListRow {
  id: string;
  sender_id: string;
  content: string | null;
  created_at: string;
  is_deleted: boolean;
  deleted_at: string | null;
  reply_to_message_id: string | null;
  edited_at: string | null;
  message_type: MessageType;
}

export interface MessageAttachmentRow {
  id: string;
  message_id: string;
  uploaded_by: string;
  storage_path: string;
  original_filename: string;
  mime_type: string;
  file_size: number | string;
  created_at: string;
}

export interface MessageReadRecord {
  message_id: string;
  user_id: string;
  read_at: string;
}

export interface MessageReactionRow {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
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

export interface MessageAttachmentView {
  id: string;
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  url: string | null;
}

export interface MessageReadRow {
  userId: string;
  readAt: string;
}

export interface MessagingPrivacyView {
  userId: string;
  whoCanMessage: string;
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

export interface ConversationPage {
  items: ConversationSummary[];
  pagination: { page: number; limit: number; hasMore: boolean };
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

export const CONVERSATION_PAGE_SIZE = 30;
export const MESSAGE_PAGE_SIZE = 30;
export const MESSAGE_MAX_LENGTH = 4000;
export const MESSAGE_RATE_LIMIT = { windowMs: 60_000, max: 30 };
export const ATTACHMENT_MAX_SIZE = 10 * 1024 * 1024; // 10 MB
export const MESSAGE_REACTION_EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏', '😠'] as const;
export const ATTACHMENT_ALLOWED_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;
