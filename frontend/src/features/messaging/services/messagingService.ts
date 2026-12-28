import { apiRequest } from '../../../services/api';
import type {
  ConversationPage,
  ConversationSummary,
  MessagePage,
  MessageView,
} from '../types';

export function listConversations(page = 1, signal?: AbortSignal): Promise<ConversationPage> {
  return apiRequest<ConversationPage>(`/conversations?page=${page}&limit=30`, {
    auth: true,
    signal,
  });
}

export function startConversation(recipientId: string): Promise<ConversationSummary> {
  return apiRequest<ConversationSummary>('/conversations', {
    method: 'POST',
    body: { recipientId },
    auth: true,
  });
}

export function getConversation(id: string, signal?: AbortSignal): Promise<ConversationSummary> {
  return apiRequest<ConversationSummary>(`/conversations/${id}`, { auth: true, signal });
}

export function listMessages(
  id: string,
  cursor?: { before: string; beforeId: string },
  signal?: AbortSignal,
): Promise<MessagePage> {
  const params = new URLSearchParams({ limit: '30' });
  if (cursor) {
    params.set('before', cursor.before);
    params.set('beforeId', cursor.beforeId);
  }
  return apiRequest<MessagePage>(`/conversations/${id}/messages?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function sendMessage(id: string, content: string): Promise<MessageView> {
  return apiRequest<MessageView>(`/conversations/${id}/messages`, {
    method: 'POST',
    body: { content },
    auth: true,
  });
}

export function markRead(id: string): Promise<{ lastReadAt: string }> {
  return apiRequest<{ lastReadAt: string }>(`/conversations/${id}/read`, {
    method: 'PATCH',
    auth: true,
  });
}

export function removeMessage(id: string, messageId: string): Promise<{ id: string; deletedAt: string | null }> {
  return apiRequest<{ id: string; deletedAt: string | null }>(
    `/conversations/${id}/messages/${messageId}`,
    { method: 'DELETE', auth: true },
  );
}
