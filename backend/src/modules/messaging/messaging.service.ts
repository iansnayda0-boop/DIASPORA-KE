import { createUserClient } from '../../config/supabase.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './messaging.repository.js';
import { triggerMessageReceived } from '../notifications/services/notificationTriggers.service.js';
import type {
  ConversationDetail,
  ConversationListRow,
  ConversationPage,
  ConversationSummary,
  MessagePage,
  MessageView,
} from './messaging.types.js';
import type {
  ConversationListQuery,
  MessageListQuery,
} from './messaging.validation.js';

const DEFAULT_NAME = 'Diaspora member';

async function personOf(
  client: ReturnType<typeof createUserClient>,
  row: ConversationListRow,
) {
  const avatars = await repository.signAvatars(client, [row.avatar_path]);
  return {
    userId: row.other_user_id,
    displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
    username: row.username,
    avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
    country: row.country,
    city: row.city,
    occupation: row.occupation,
  };
}

function toSummary(row: ConversationListRow, participant: ConversationSummary['participant']): ConversationSummary {
  return {
    id: row.conversation_id,
    participant,
    status: row.status,
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at,
    lastMessagePreview: row.last_message_preview,
    unreadCount: Number(row.unread_count ?? 0),
    isArchived: row.is_archived,
    canSend: row.can_send,
  };
}

export async function listConversations(
  viewer: AuthenticatedUser,
  query: ConversationListQuery,
): Promise<ConversationPage> {
  const client = createUserClient(viewer.accessToken);
  const offset = (query.page - 1) * query.limit;
  const rows = await repository.listConversationsRpc(client, query.limit, offset);

  const avatars = await repository.signAvatars(
    client,
    rows.map((row) => row.avatar_path),
  );

  const items = rows.map((row) =>
    toSummary(row, {
      userId: row.other_user_id,
      displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
      username: row.username,
      avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
      country: row.country,
      city: row.city,
      occupation: row.occupation,
    }),
  );

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      // The next page exists only when this page was full.
      hasMore: items.length === query.limit,
    },
  };
}

export async function startConversation(
  viewer: AuthenticatedUser,
  recipientId: string,
): Promise<ConversationDetail> {
  const client = createUserClient(viewer.accessToken);
  const created = await repository.startConversationRpc(client, recipientId);
  // Read the conversation back so the caller gets the participant and canSend.
  return getConversation(viewer, created.id);
}

export async function getConversation(
  viewer: AuthenticatedUser,
  conversationId: string,
): Promise<ConversationDetail> {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.getConversationRpc(client, conversationId);
  const row = rows[0];
  if (!row) {
    const { AppError } = await import('../../utils/AppError.js');
    throw AppError.notFound('That conversation was not found');
  }
  return toSummary(row, await personOf(client, row));
}

export async function listMessages(
  viewer: AuthenticatedUser,
  conversationId: string,
  query: MessageListQuery,
): Promise<MessagePage> {
  const client = createUserClient(viewer.accessToken);
  const limit = query.limit;
  const rows = await repository.listMessagesRpc(
    client,
    conversationId,
    query.before ?? null,
    query.beforeId ?? null,
    limit + 1,
  );

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  const items: MessageView[] = page.map((row) => ({
    id: row.id,
    senderId: row.sender_id,
    content: row.content,
    isDeleted: row.is_deleted,
    createdAt: row.created_at,
    deletedAt: row.deleted_at,
    isMine: row.sender_id === viewer.id,
  }));

  const oldest = page[page.length - 1];
  return {
    items,
    hasMore,
    nextCursor: oldest ? { before: oldest.created_at, beforeId: oldest.id } : null,
  };
}

export async function sendMessage(
  viewer: AuthenticatedUser,
  conversationId: string,
  content: string,
): Promise<MessageView> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.sendMessageRpc(client, conversationId, content.trim());
  await triggerMessageReceived({
    messageId: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
  });
  return {
    id: row.id,
    senderId: row.sender_id,
    content: row.content,
    isDeleted: false,
    createdAt: row.created_at,
    deletedAt: null,
    isMine: row.sender_id === viewer.id,
  };
}

export async function markRead(
  viewer: AuthenticatedUser,
  conversationId: string,
): Promise<{ lastReadAt: string }> {
  const client = createUserClient(viewer.accessToken);
  const lastReadAt = await repository.markReadRpc(client, conversationId);
  return { lastReadAt };
}

export async function deleteMessage(
  viewer: AuthenticatedUser,
  messageId: string,
): Promise<{ id: string; deletedAt: string | null }> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.deleteMessageRpc(client, messageId);
  return { id: row.id, deletedAt: row.deleted_at };
}
