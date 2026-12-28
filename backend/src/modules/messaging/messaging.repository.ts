import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type {
  ConversationListRow,
  ConversationRow,
  MessageRow,
} from './messaging.types.js';

const NOT_READY = 'The messaging tables are not set up on the server yet';

export function messagingError(
  error: { code?: string; message?: string; details?: string | null } | null,
  fallbackMessage = 'The messaging request could not be completed',
): AppError {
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
  if (error) throw messagingError(error, fallbackMessage);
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
): Promise<MessageRow> {
  return callRpc<MessageRow>(
    client,
    'send_message',
    { p_conversation: conversationId, p_content: content },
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

export interface MessageListRow {
  id: string;
  sender_id: string;
  content: string | null;
  created_at: string;
  is_deleted: boolean;
  deleted_at: string | null;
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

export async function signAvatars(
  client: SupabaseClient,
  paths: (string | null)[],
): Promise<Map<string, string>> {
  const { signPaths } = await import('../../utils/supabaseErrors.js');
  return signPaths(client, 'profile-avatars', paths);
}
