import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type {
  ConversationListRow,
  ConversationRow,
  MessageRow,
  MessageListRow,
  MessageAttachmentRow,
  MessageReadRecord,
  MessageReactionRow,
} from './messaging.types.js';

const NOT_READY =
  'Messaging database setup is incomplete. Apply the messaging migrations and refresh the database schema cache.';

export function messagingError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage = 'The messaging request could not be completed',
  functionName?: string,
): AppError {
  if (error) {
    // Record the real PostgREST/PostgreSQL failure on the server. The message
    // below never returns raw database text to ordinary users.
    console.error('[messaging] database request failed', {
      function: functionName ?? null,
      code: error.code ?? null,
      message: error.message ?? null,
      details: error.details ?? null,
    });
  }
  if (error?.code === 'PGRST202' || error?.code === '42883') {
    const target = functionName ? `database function ${functionName}` : 'a database function';
    return new AppError(
      503,
      'MESSAGING_RPC_UNRESOLVED',
      `The messaging API could not resolve ${target}. Apply migration 0057, refresh the Supabase schema cache, then retry.`,
    );
  }
  if (error?.code === 'PGRST204' || error?.code === '42703') {
    return new AppError(
      503,
      'MESSAGING_SCHEMA_OUTDATED',
      'The messaging database is missing a field required by this feature. Apply migration 0057, then retry.',
    );
  }
  if (error?.code === 'PGRST205' || error?.code === '42P01') {
    return new AppError(
      503,
      'MESSAGING_SCHEMA_MISSING',
      'A required messaging database table is unavailable. Verify the messaging migrations on this project.',
    );
  }
  if (
    error?.code === 'PGRST002' ||
    error?.code === '08000' ||
    error?.code === '08006' ||
    /network|timeout|fetch failed|econnrefused|enotfound/i.test(error?.message ?? '')
  ) {
    return new AppError(
      503,
      'MESSAGING_SERVICE_UNAVAILABLE',
      'The messaging service cannot be reached right now. Check your connection and try again.',
    );
  }
  return mapPhaseError(
    error,
    NOT_READY,
    new AppError(500, 'MESSAGING_STORE_ERROR', fallbackMessage),
  );
}

async function callRpc<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  fallbackMessage: string,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw messagingError(error, fallbackMessage, fn);
  return data as T;
}

export function listConversationsRpc(
  client: SupabaseClient,
  limit: number,
  offset: number,
): Promise<ConversationListRow[]> {
  return callRpc<ConversationListRow[]>(
    client,
    'list_conversations',
    { p_limit: limit, p_offset: offset },
    'The inbox could not be loaded',
  );
}

export function startConversationRpc(
  client: SupabaseClient,
  recipientId: string,
): Promise<ConversationRow> {
  return callRpc<ConversationRow>(
    client,
    'start_conversation',
    { p_recipient: recipientId },
    'The conversation could not be started',
  );
}

export function getConversationRpc(
  client: SupabaseClient,
  conversationId: string,
): Promise<ConversationListRow[]> {
  return callRpc<ConversationListRow[]>(
    client,
    'get_conversation',
    { p_conversation: conversationId },
    'The conversation could not be loaded',
  );
}

export function sendMessageRpc(
  client: SupabaseClient,
  conversationId: string,
  content: string,
  replyTo?: string | null,
  clientMessageId?: string | null,
): Promise<MessageRow> {
  return callRpc<MessageRow>(
    client,
    'send_message',
    {
      p_conversation: conversationId,
      p_content: content,
      p_reply_to: replyTo ?? null,
      p_client_message_id: clientMessageId ?? null,
    },
    'The message could not be sent',
  );
}

export function markReadRpc(
  client: SupabaseClient,
  conversationId: string,
): Promise<string> {
  return callRpc<string>(
    client,
    'mark_conversation_read',
    { p_conversation: conversationId },
    'The conversation could not be marked as read',
  );
}

export function listMessagesRpc(
  client: SupabaseClient,
  conversationId: string,
  before: string | null,
  beforeId: string | null,
  limit: number,
): Promise<MessageListRow[]> {
  return callRpc<MessageListRow[]>(
    client,
    'list_messages',
    {
      p_conversation: conversationId,
      p_before: before,
      p_before_id: beforeId,
      p_limit: limit,
    },
    'The messages could not be loaded',
  );
}

export function deleteMessageRpc(
  client: SupabaseClient,
  messageId: string,
): Promise<MessageRow> {
  return callRpc<MessageRow>(
    client,
    'delete_own_message',
    { p_message: messageId },
    'The message could not be removed',
  );
}

export function editMessageRpc(
  client: SupabaseClient,
  messageId: string,
  content: string,
): Promise<MessageRow> {
  return callRpc<MessageRow>(
    client,
    'edit_message',
    { p_message: messageId, p_content: content },
    'The message could not be edited',
  );
}

export function markMessageReadRpc(
  client: SupabaseClient,
  messageId: string,
): Promise<void> {
  return callRpc<void>(
    client,
    'mark_message_read',
    { p_message: messageId },
    'The message could not be marked as read',
  );
}

export function sendMessageAttachmentRpc(
  client: SupabaseClient,
  conversationId: string,
  storagePath: string,
  originalFilename: string,
  mimeType: string,
  fileSize: number,
  caption?: string | null,
  replyToMessageId?: string | null,
  clientMessageId?: string | null,
): Promise<MessageRow> {
  return callRpc(
    client,
    'send_message_attachment',
    {
      p_conversation: conversationId,
      p_storage_path: storagePath,
      p_original_filename: originalFilename,
      p_mime_type: mimeType,
      p_file_size: fileSize,
      p_caption: caption ?? null,
      p_reply_to: replyToMessageId ?? null,
      p_client_message_id: clientMessageId ?? null,
    },
    'The attachment could not be sent',
  );
}

export async function listMessageAttachments(
  client: SupabaseClient,
  messageIds: string[],
): Promise<MessageAttachmentRow[]> {
  if (messageIds.length === 0) return [];
  const { data, error } = await client
    .from('message_attachments')
    .select('id, message_id, uploaded_by, storage_path, original_filename, mime_type, file_size, created_at')
    .in('message_id', messageIds);
  if (error) throw messagingError(error, 'Message attachments could not be loaded');
  return (data ?? []) as MessageAttachmentRow[];
}

export async function listMessageReadRecords(
  client: SupabaseClient,
  messageIds: string[],
): Promise<MessageReadRecord[]> {
  if (messageIds.length === 0) return [];
  const { data, error } = await client
    .from('message_reads')
    .select('message_id, user_id, read_at')
    .in('message_id', messageIds);
  if (error) throw messagingError(error, 'Message read receipts could not be loaded');
  return (data ?? []) as MessageReadRecord[];
}

export async function signMessageAttachments(
  client: SupabaseClient,
  paths: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return new Map();
  const { data, error } = await client.storage
    .from('message-attachments')
    .createSignedUrls(unique, 60 * 60);
  if (error || !data) {
    console.error('[storage] message attachment signing failed', { message: error?.message });
    return new Map();
  }
  const signedUrls = new Map<string, string>();
  for (const item of data) {
    if (item.path && item.signedUrl) {
      signedUrls.set(item.path, item.signedUrl);
    } else if (item.path) {
      console.error('[storage] message attachment has no signed URL', { path: item.path });
    }
  }
  return signedUrls;
}

export function setConversationFavouriteRpc(
  client: SupabaseClient,
  conversationId: string,
  favourite: boolean,
): Promise<boolean> {
  return callRpc<boolean>(
    client,
    'set_conversation_favourite',
    { p_conversation: conversationId, p_favourite: favourite },
    'The favourite setting could not be updated',
  );
}

export function setConversationArchivedRpc(
  client: SupabaseClient,
  conversationId: string,
  archived: boolean,
): Promise<boolean> {
  return callRpc<boolean>(
    client,
    'set_conversation_archived',
    { p_conversation: conversationId, p_archived: archived },
    'The archive setting could not be updated',
  );
}

export function toggleMessageReactionRpc(
  client: SupabaseClient,
  messageId: string,
  emoji: string,
): Promise<MessageReactionRow[]> {
  return callRpc<MessageReactionRow[]>(
    client,
    'toggle_message_reaction',
    { p_message: messageId, p_emoji: emoji },
    'The reaction could not be updated',
  );
}

export async function listMessageReactions(
  client: SupabaseClient,
  messageIds: string[],
): Promise<MessageReactionRow[]> {
  if (messageIds.length === 0) return [];
  return callRpc<MessageReactionRow[]>(
    client,
    'get_message_reactions',
    { p_message_ids: [...new Set(messageIds)] },
    'Message reactions could not be loaded',
  );
}

export function getMessageReadsRpc(
  client: SupabaseClient,
  messageId: string,
): Promise<{ user_id: string; read_at: string }[]> {
  return callRpc(
    client,
    'get_message_reads',
    { p_message: messageId },
    'Read receipts could not be loaded',
  );
}

export function getMessagingPrivacyRpc(
  client: SupabaseClient,
  userId: string,
): Promise<{
  user_id: string;
  who_can_message: string;
  show_online_status: boolean;
  show_last_seen: boolean;
  enable_read_receipts: boolean;
  allow_attachments: boolean;
  allow_message_notifications: boolean;
} | null> {
  return callRpc(
    client,
    'get_messaging_privacy',
    { p_user: userId },
    'Privacy settings could not be loaded',
  );
}

export function updateMessagingPrivacyRpc(
  client: SupabaseClient,
  whoCanMessage?: string | null,
  showOnlineStatus?: boolean | null,
  showLastSeen?: boolean | null,
  enableReadReceipts?: boolean | null,
  allowAttachments?: boolean | null,
  allowMessageNotifications?: boolean | null,
): Promise<{
  user_id: string;
  who_can_message: string;
  show_online_status: boolean;
  show_last_seen: boolean;
  enable_read_receipts: boolean;
  allow_attachments: boolean;
  allow_message_notifications: boolean;
}> {
  return callRpc(
    client,
    'update_messaging_privacy',
    {
      p_who_can_message: whoCanMessage ?? null,
      p_show_online_status: showOnlineStatus ?? null,
      p_show_last_seen: showLastSeen ?? null,
      p_enable_read_receipts: enableReadReceipts ?? null,
      p_allow_attachments: allowAttachments ?? null,
      p_allow_message_notifications: allowMessageNotifications ?? null,
    },
    'Privacy settings could not be updated',
  );
}

export function updatePresenceRpc(client: SupabaseClient): Promise<void> {
  return callRpc<void>(client, 'update_presence', {}, 'Presence could not be updated');
}

export function discoverVerifiedMembersRpc(
  client: SupabaseClient,
  search?: string | null,
  country?: string | null,
  city?: string | null,
  profession?: string | null,
  limit?: number,
  offset?: number,
): Promise<{
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_path: string | null;
  country: string | null;
  city: string | null;
  occupation: string | null;
  bio: string | null;
  is_online: boolean;
  last_seen_at: string | null;
}[]> {
  return callRpc(
    client,
    'discover_verified_members',
    {
      p_search: search ?? null,
      p_country: country ?? null,
      p_city: city ?? null,
      p_profession: profession ?? null,
      p_limit: limit ?? 20,
      p_offset: offset ?? 0,
    },
    'Verified members could not be loaded',
  );
}

export function unreadMessageCountRpc(client: SupabaseClient): Promise<number | string> {
  return callRpc<number | string>(
    client,
    'get_unread_message_count',
    {},
    'The unread message count could not be loaded',
  );
}

export async function signAvatars(
  client: SupabaseClient,
  paths: (string | null)[],
): Promise<Map<string, string>> {
  const { signPaths } = await import('../../utils/supabaseErrors.js');
  return signPaths(client, 'profile-avatars', paths);
}
