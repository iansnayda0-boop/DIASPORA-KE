import { apiRequest } from '../../../services/api';
import type {
  ConversationPage,
  ConversationSummary,
  MessagePage,
  MessageReactionGroup,
  MessageReactionView,
  MessageView,
  MessagingPrivacyView,
  VerifiedMemberPage,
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
  cursor?: { before: string; beforeId: string } | null,
  signal?: AbortSignal,
): Promise<MessagePage> {
  const params = new URLSearchParams({ limit: '30' });
  if (cursor) {
    params.set('before', cursor.before);
    if (cursor.beforeId) {
      params.set('beforeId', cursor.beforeId);
    }
  }
  return apiRequest<MessagePage>(`/conversations/${id}/messages?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export async function getMessageReactions(messageIds: string[]): Promise<MessageReactionGroup[]> {
  const uniqueIds = [...new Set(messageIds)];
  const groups: MessageReactionGroup[] = [];
  for (let start = 0; start < uniqueIds.length; start += 50) {
    const params = new URLSearchParams({ messageIds: uniqueIds.slice(start, start + 50).join(',') });
    const batch = await apiRequest<MessageReactionGroup[]>(
      `/conversations/messages/reactions?${params.toString()}`,
      { auth: true },
    );
    groups.push(...batch);
  }
  return groups;
}

export function sendMessage(
  id: string,
  content: string,
  replyToMessageId?: string,
  clientMessageId?: string,
): Promise<MessageView> {
  return apiRequest<MessageView>(`/conversations/${id}/messages`, {
    method: 'POST',
    body: { content, replyToMessageId, clientMessageId },
    auth: true,
  });
}

export function removeMessage(id: string, messageId: string): Promise<{ id: string; deletedAt: string | null }> {
  return apiRequest<{ id: string; deletedAt: string | null }>(
    `/conversations/${id}/messages/${messageId}`,
    { method: 'DELETE', auth: true },
  );
}

export function markRead(id: string): Promise<{ lastReadAt: string }> {
  return apiRequest<{ lastReadAt: string }>(`/conversations/${id}/read`, {
    method: 'PATCH',
    auth: true,
  });
}

export function editMessage(
  conversationId: string,
  messageId: string,
  content: string,
): Promise<MessageView> {
  return apiRequest<MessageView>(`/conversations/${conversationId}/messages/${messageId}`, {
    method: 'PATCH',
    body: { content },
    auth: true,
  });
}

export function markMessageRead(messageId: string): Promise<void> {
  return apiRequest<void>(`/conversations/messages/${messageId}/read`, {
    method: 'POST',
    auth: true,
  });
}

export function addMessageAttachment(
  id: string,
  storagePath: string,
  originalFilename: string,
  mimeType: string,
  fileSize: number,
  caption?: string,
  replyToMessageId?: string,
  clientMessageId?: string,
): Promise<MessageView> {
  return apiRequest<MessageView>(
    `/conversations/${id}/messages/attachments`,
    {
      method: 'POST',
      body: {
        storagePath,
        originalFilename,
        mimeType,
        fileSize,
        caption,
        replyToMessageId,
        clientMessageId,
      },
      auth: true,
    }
  );
}

export function getMessageReads(messageId: string): Promise<{ userId: string; readAt: string }[]> {
  return apiRequest<{ userId: string; readAt: string }[]>(`/conversations/messages/${messageId}/reads`, {
    auth: true,
  });
}

export function getMessagingPrivacy(): Promise<MessagingPrivacyView> {
  return apiRequest<MessagingPrivacyView>('/conversations/privacy', {
    auth: true,
  });
}

export function updateMessagingPrivacy(
  whoCanMessage?: string,
  showOnlineStatus?: boolean,
  showLastSeen?: boolean,
  enableReadReceipts?: boolean,
  allowAttachments?: boolean,
  allowMessageNotifications?: boolean,
): Promise<MessagingPrivacyView> {
  return apiRequest<MessagingPrivacyView>('/conversations/privacy/me', {
    method: 'PATCH',
    body: {
      whoCanMessage,
      showOnlineStatus,
      showLastSeen,
      enableReadReceipts,
      allowAttachments,
      allowMessageNotifications,
    },
    auth: true,
  });
}

export function updatePresence(): Promise<void> {
  return apiRequest<void>('/conversations/presence', {
    method: 'POST',
    auth: true,
  });
}

export function discoverVerifiedMembers(
  search?: string,
  country?: string,
  city?: string,
  profession?: string,
  limit?: number,
  page = 1,
  signal?: AbortSignal,
): Promise<VerifiedMemberPage> {
  const params = new URLSearchParams();
  if (search) params.set('q', search);
  if (country) params.set('country', country);
  if (city) params.set('city', city);
  if (profession) params.set('profession', profession);
  if (limit) params.set('limit', String(limit));
  params.set('page', String(page));
  return apiRequest<VerifiedMemberPage>(`/conversations/verified-members?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function getUnreadMessageCount(signal?: AbortSignal): Promise<{ count: number }> {
  return apiRequest<{ count: number }>('/conversations/unread-count', {
    auth: true,
    signal,
  });
}

export function setConversationFavourite(
  id: string,
  favourite: boolean,
): Promise<{ isFavourite: boolean }> {
  return apiRequest<{ isFavourite: boolean }>(`/conversations/${id}/favourite`, {
    method: 'PATCH',
    body: { favourite },
    auth: true,
  });
}

export function setConversationArchived(
  id: string,
  archived: boolean,
): Promise<{ isArchived: boolean }> {
  return apiRequest<{ isArchived: boolean }>(`/conversations/${id}/archive`, {
    method: 'PATCH',
    body: { archived },
    auth: true,
  });
}

export function toggleMessageReaction(
  messageId: string,
  emoji: string,
): Promise<MessageReactionView[]> {
  return apiRequest<MessageReactionView[]>(`/conversations/messages/${messageId}/reactions`, {
    method: 'POST',
    body: { emoji },
    auth: true,
  });
}
