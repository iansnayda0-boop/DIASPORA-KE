export type ConversationStatus = 'ACTIVE' | 'ARCHIVED';
export type MessageType = 'TEXT';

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
  created_at: string;
}

export interface ConversationPerson {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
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
  canSend: boolean;
}

export interface ConversationDetail extends ConversationSummary {}

export interface MessageView {
  id: string;
  senderId: string;
  content: string | null;
  isDeleted: boolean;
  createdAt: string;
  deletedAt: string | null;
  isMine: boolean;
}

export interface ConversationPage {
  items: ConversationSummary[];
  pagination: { page: number; limit: number; hasMore: boolean };
}

export interface MessagePage {
  items: MessageView[];
  hasMore: boolean;
  nextCursor: { before: string; beforeId: string } | null;
}

export const CONVERSATION_PAGE_SIZE = 30;
export const MESSAGE_PAGE_SIZE = 30;
export const MESSAGE_MAX_LENGTH = 4000;
export const MESSAGE_RATE_LIMIT = { windowMs: 60_000, max: 30 };
