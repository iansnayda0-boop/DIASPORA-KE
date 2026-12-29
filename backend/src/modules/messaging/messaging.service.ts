import { createUserClient, getAdminClient } from '../../config/supabase.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import * as repository from './messaging.repository.js';
import { triggerMessageReceived } from '../notifications/services/notificationTriggers.service.js';
import { AppError } from '../../utils/AppError.js';
import { ATTACHMENT_MAX_SIZE } from './messaging.types.js';
import type {
  ConversationDetail,
  ConversationListRow,
  ConversationPage,
  ConversationSummary,
  MessagePage,
  MessageView,
  MessageAttachmentView,
  MessagingPrivacyView,
  VerifiedMemberDiscovery,
  VerifiedMemberPage,
} from './messaging.types.js';
import type {
  ConversationListQuery,
  MessageListQuery,
  SendMessageInput,
  StartConversationInput,
} from './messaging.validation.js';
import { hasValidAttachmentSignature } from './attachmentSignature.js';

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
    isVerified: row.other_is_verified,
    isOnline: row.is_online,
    lastSeenAt: row.last_seen_at,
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
    canAttach: row.can_attach,
  };
}

export async function listConversations(
  viewer: AuthenticatedUser,
  query: ConversationListQuery,
): Promise<ConversationPage> {
  const client = createUserClient(viewer.accessToken);
  const offset = (query.page - 1) * query.limit;
  const rows = await repository.listConversationsRpc(client, query.limit + 1, offset);
  const hasMore = rows.length > query.limit;
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows;

  const avatars = await repository.signAvatars(
    client,
    pageRows.map((row) => row.avatar_path),
  );

  const items = pageRows.map((row) =>
    toSummary(row, {
      userId: row.other_user_id,
      displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
      username: row.username,
      avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
      country: row.country,
      city: row.city,
      occupation: row.occupation,
      isVerified: row.other_is_verified,
      isOnline: row.is_online,
      lastSeenAt: row.last_seen_at,
    }),
  );

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      hasMore,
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
  const messageIds = page.map((row) => row.id);
  const [attachments, readRecords] = await Promise.all([
    repository.listMessageAttachments(client, messageIds),
    repository.listMessageReadRecords(client, messageIds),
  ]);
  const signedUrls = await repository.signMessageAttachments(
    client,
    attachments.map((attachment) => attachment.storage_path),
  );
  const attachmentsByMessage = new Map<string, MessageAttachmentView[]>();
  for (const attachment of attachments) {
    const current = attachmentsByMessage.get(attachment.message_id) ?? [];
    current.push({
      id: attachment.id,
      storagePath: attachment.storage_path,
      originalFilename: attachment.original_filename,
      mimeType: attachment.mime_type,
      fileSize: Number(attachment.file_size),
      url: signedUrls.get(attachment.storage_path) ?? null,
    });
    attachmentsByMessage.set(attachment.message_id, current);
  }
  const readByMessage = new Set(
    readRecords
      .filter((record) => record.user_id !== viewer.id)
      .map((record) => record.message_id),
  );

  const items: MessageView[] = page.map((row) => ({
    id: row.id,
    senderId: row.sender_id,
    content: row.content,
    isDeleted: row.is_deleted,
    createdAt: row.created_at,
    deletedAt: row.deleted_at,
    isMine: row.sender_id === viewer.id,
    replyToMessageId: row.reply_to_message_id,
    editedAt: row.edited_at,
    isRead: row.sender_id === viewer.id && readByMessage.has(row.id),
    attachments: attachmentsByMessage.get(row.id) ?? [],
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
  replyToMessageId?: string,
): Promise<MessageView> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.sendMessageRpc(
    client,
    conversationId,
    content.trim(),
    replyToMessageId,
  );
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
    replyToMessageId: row.reply_to_message_id,
    editedAt: row.edited_at,
    isRead: false,
    attachments: [],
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

export async function editMessage(
  viewer: AuthenticatedUser,
  messageId: string,
  content: string,
): Promise<MessageView> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.editMessageRpc(client, messageId, content.trim());
  return {
    id: row.id,
    senderId: row.sender_id,
    content: row.content,
    isDeleted: row.deleted_at !== null,
    createdAt: row.created_at,
    deletedAt: row.deleted_at,
    isMine: row.sender_id === viewer.id,
    replyToMessageId: row.reply_to_message_id,
    editedAt: row.edited_at,
    isRead: false,
  };
}

export async function markMessageRead(
  viewer: AuthenticatedUser,
  messageId: string,
): Promise<void> {
  const client = createUserClient(viewer.accessToken);
  await repository.markMessageReadRpc(client, messageId);
}

export async function addMessageAttachment(
  viewer: AuthenticatedUser,
  conversationId: string,
  storagePath: string,
  originalFilename: string,
  mimeType: string,
  fileSize: number,
  caption?: string,
  replyToMessageId?: string,
): Promise<MessageView> {
  const pathParts = storagePath.split('/');
  const objectId = pathParts[2] ?? '';
  if (
    pathParts.length !== 3 ||
    pathParts[0] !== conversationId ||
    pathParts[1] !== viewer.id ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(objectId)
  ) {
    throw AppError.badRequest('INVALID_ATTACHMENT', 'The attachment information is not valid');
  }

  const { data: object, error: downloadError } = await getAdminClient()
    .storage.from('message-attachments')
    .download(storagePath);
  if (downloadError || !object) {
    console.error('[messaging] uploaded attachment could not be inspected', {
      code: downloadError?.name ?? 'OBJECT_NOT_FOUND',
    });
    throw AppError.badRequest('INVALID_ATTACHMENT', 'The uploaded file could not be verified');
  }
  if (object.size !== fileSize || object.size > ATTACHMENT_MAX_SIZE) {
    throw AppError.badRequest('INVALID_ATTACHMENT', 'The uploaded file size could not be verified');
  }
  const actualBytes = Buffer.from(await object.arrayBuffer());
  if (!hasValidAttachmentSignature(mimeType, actualBytes)) {
    throw AppError.badRequest('INVALID_ATTACHMENT', 'The file type does not match its contents');
  }

  const client = createUserClient(viewer.accessToken);
  const row = await repository.sendMessageAttachmentRpc(
    client,
    conversationId,
    storagePath,
    originalFilename,
    mimeType,
    fileSize,
    caption,
    replyToMessageId,
  );
  await triggerMessageReceived({
    messageId: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
  });
  const [attachments, signedUrls] = await Promise.all([
    repository.listMessageAttachments(client, [row.id]),
    repository.signMessageAttachments(client, [storagePath]),
  ]);
  return {
    id: row.id,
    senderId: row.sender_id,
    content: row.content,
    isDeleted: false,
    createdAt: row.created_at,
    deletedAt: null,
    isMine: true,
    replyToMessageId: row.reply_to_message_id,
    editedAt: row.edited_at,
    isRead: false,
    attachments: attachments.map((attachment) => ({
      id: attachment.id,
      storagePath: attachment.storage_path,
      originalFilename: attachment.original_filename,
      mimeType: attachment.mime_type,
      fileSize: Number(attachment.file_size),
      url: signedUrls.get(attachment.storage_path) ?? null,
    })),
  };
}

export async function getMessageReads(
  viewer: AuthenticatedUser,
  messageId: string,
): Promise<{ userId: string; readAt: string }[]> {
  const client = createUserClient(viewer.accessToken);
  const rows = await repository.getMessageReadsRpc(client, messageId);
  return rows.map((r) => ({
    userId: r.user_id,
    readAt: r.read_at,
  }));
}

export async function getMessagingPrivacy(
  viewer: AuthenticatedUser,
  userId?: string,
): Promise<MessagingPrivacyView> {
  const client = createUserClient(viewer.accessToken);
  if (userId && userId !== viewer.id) {
    throw AppError.forbidden('You can only view your own messaging privacy settings');
  }
  const row = await repository.getMessagingPrivacyRpc(client, viewer.id);
  if (!row) {
    throw new AppError(500, 'MESSAGING_SETTINGS_MISSING', 'Your messaging privacy settings could not be loaded');
  }
  return {
    userId: row.user_id,
    whoCanMessage: row.who_can_message,
    showOnlineStatus: row.show_online_status,
    showLastSeen: row.show_last_seen,
    enableReadReceipts: row.enable_read_receipts,
    allowAttachments: row.allow_attachments,
    allowMessageNotifications: row.allow_message_notifications,
  };
}

export async function updateMessagingPrivacy(
  viewer: AuthenticatedUser,
  whoCanMessage?: string,
  showOnlineStatus?: boolean,
  showLastSeen?: boolean,
  enableReadReceipts?: boolean,
  allowAttachments?: boolean,
  allowMessageNotifications?: boolean,
): Promise<MessagingPrivacyView> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.updateMessagingPrivacyRpc(
    client,
    'ALL_ELIGIBLE',
    showOnlineStatus ?? null,
    showLastSeen ?? null,
    enableReadReceipts ?? null,
    allowAttachments ?? null,
    allowMessageNotifications ?? null,
  );
  return {
    userId: row.user_id,
    whoCanMessage: row.who_can_message,
    showOnlineStatus: row.show_online_status,
    showLastSeen: row.show_last_seen,
    enableReadReceipts: row.enable_read_receipts,
    allowAttachments: row.allow_attachments,
    allowMessageNotifications: row.allow_message_notifications,
  };
}

export async function updatePresence(
  viewer: AuthenticatedUser,
): Promise<void> {
  const client = createUserClient(viewer.accessToken);
  await repository.updatePresenceRpc(client);
}

export async function discoverVerifiedMembers(
  viewer: AuthenticatedUser,
  search?: string | null,
  country?: string | null,
  city?: string | null,
  profession?: string | null,
  page = 1,
  limit?: number,
): Promise<VerifiedMemberPage> {
  const client = createUserClient(viewer.accessToken);
  const pageSize = limit ?? 20;
  const rows = await repository.discoverVerifiedMembersRpc(
    client,
    search,
    country,
    city,
    profession,
    pageSize + 1,
    (page - 1) * pageSize,
  );
  const hasMore = rows.length > pageSize;
  const pageRows = hasMore ? rows.slice(0, pageSize) : rows;
  const avatars = await repository.signAvatars(client, pageRows.map((r) => r.avatar_path));

  const items: VerifiedMemberDiscovery[] = pageRows.map((row) => ({
    userId: row.user_id,
    displayName: row.full_name ?? row.username ?? DEFAULT_NAME,
    username: row.username,
    avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null,
    country: row.country,
    city: row.city,
    occupation: row.occupation,
    bio: row.bio,
    isOnline: row.is_online,
    lastSeenAt: row.last_seen_at,
  }));
  return { items, pagination: { page, limit: pageSize, hasMore } };
}

export async function getUnreadMessageCount(viewer: AuthenticatedUser): Promise<number> {
  const client = createUserClient(viewer.accessToken);
  return Number(await repository.unreadMessageCountRpc(client));
}
