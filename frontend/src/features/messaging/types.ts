export type ConversationStatus = 'ACTIVE' | 'ARCHIVED';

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

export interface ConversationPage {
  items: ConversationSummary[];
  pagination: { page: number; limit: number; hasMore: boolean };
}

export interface MessageView {
  id: string;
  senderId: string;
  content: string | null;
  isDeleted: boolean;
  createdAt: string;
  deletedAt: string | null;
  isMine: boolean;
}

export interface MessagePage {
  items: MessageView[];
  hasMore: boolean;
  nextCursor: { before: string; beforeId: string } | null;
}

export const MESSAGE_MAX_LENGTH = 4000;
