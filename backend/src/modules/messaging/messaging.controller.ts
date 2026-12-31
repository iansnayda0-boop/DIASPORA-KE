import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as messagingService from './messaging.service.js';
import type {
  ConversationListQuery,
  MessageListQuery,
  MessageReactionsQuery,
  SendMessageInput,
  StartConversationInput,
  AddAttachmentInput,
  VerifiedMembersQuery,
  UpdatePrivacyInput,
} from './messaging.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

function queryOf<T>(request: Request): T {
  return request.validatedQuery as T;
}

function idOf(request: Request): string {
  return (request.params as { id: string }).id;
}

export const listConversations = asyncHandler(async (request: Request, response: Response) => {
  const page = await messagingService.listConversations(
    currentUser(request),
    queryOf<ConversationListQuery>(request),
  );
  response.json(success(page, 'Conversations retrieved successfully'));
});

export const startConversation = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as StartConversationInput;
  const conversation = await messagingService.startConversation(
    currentUser(request),
    input.recipientId,
  );
  response.status(201).json(success(conversation, 'Conversation ready'));
});

export const getConversation = asyncHandler(async (request: Request, response: Response) => {
  const conversation = await messagingService.getConversation(currentUser(request), idOf(request));
  response.json(success(conversation, 'Conversation retrieved successfully'));
});

export const listMessages = asyncHandler(async (request: Request, response: Response) => {
  const page = await messagingService.listMessages(
    currentUser(request),
    idOf(request),
    queryOf<MessageListQuery>(request),
  );
  response.json(success(page, 'Messages retrieved successfully'));
});

export const getMessageReactions = asyncHandler(async (request: Request, response: Response) => {
  const query = queryOf<MessageReactionsQuery>(request);
  const reactions = await messagingService.getMessageReactions(
    currentUser(request),
    query.messageIds,
  );
  response.json(success(reactions, 'Message reactions retrieved'));
});

export const sendMessage = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as SendMessageInput;
  const message = await messagingService.sendMessage(
    currentUser(request),
    idOf(request),
    input.content,
    input.replyToMessageId,
    input.clientMessageId,
  );
  response.status(201).json(success(message, 'Message sent'));
});

export const markRead = asyncHandler(async (request: Request, response: Response) => {
  const result = await messagingService.markRead(currentUser(request), idOf(request));
  response.json(success(result, 'Conversation marked as read'));
});

export const deleteMessage = asyncHandler(async (request: Request, response: Response) => {
  const { messageId } = request.params as { messageId: string };
  const result = await messagingService.deleteMessage(currentUser(request), messageId);
  response.json(success(result, 'Message removed'));
});

export const editMessage = asyncHandler(async (request: Request, response: Response) => {
  const { messageId } = request.params as { messageId: string };
  const input = request.body as { content: string };
  const message = await messagingService.editMessage(currentUser(request), messageId, input.content);
  response.json(success(message, 'Message updated'));
});

export const markMessageRead = asyncHandler(async (request: Request, response: Response) => {
  const { messageId } = request.params as { messageId: string };
  await messagingService.markMessageRead(currentUser(request), messageId);
  response.json(success({ messageId }, 'Message marked as read'));
});

export const addAttachment = asyncHandler(async (request: Request, response: Response) => {
  const conversationId = idOf(request);
  const input = request.body as AddAttachmentInput;
  const attachment = await messagingService.addMessageAttachment(
    currentUser(request),
    conversationId,
    input.storagePath,
    input.originalFilename,
    input.mimeType,
    input.fileSize,
    input.caption,
    input.replyToMessageId,
    input.clientMessageId,
  );
  response.status(201).json(success(attachment, 'Attachment sent'));
});

export const getMessageReads = asyncHandler(async (request: Request, response: Response) => {
  const { messageId } = request.params as { messageId: string };
  const reads = await messagingService.getMessageReads(currentUser(request), messageId);
  response.json(success(reads, 'Read receipts retrieved'));
});

export const getMessagingPrivacy = asyncHandler(async (request: Request, response: Response) => {
  const userId = request.params.userId as string | undefined;
  const privacy = await messagingService.getMessagingPrivacy(currentUser(request), userId);
  response.json(success(privacy, 'Messaging privacy retrieved'));
});

export const updateMessagingPrivacy = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as UpdatePrivacyInput;
  const privacy = await messagingService.updateMessagingPrivacy(
    currentUser(request),
    input.whoCanMessage,
    input.showOnlineStatus,
    input.showLastSeen,
    input.enableReadReceipts,
    input.allowAttachments,
    input.allowMessageNotifications,
  );
  response.json(success(privacy, 'Messaging privacy updated'));
});

export const updatePresence = asyncHandler(async (request: Request, response: Response) => {
  await messagingService.updatePresence(currentUser(request));
  response.json(success({ ok: true }, 'Presence updated'));
});

export const discoverVerifiedMembers = asyncHandler(async (request: Request, response: Response) => {
  const query = queryOf<VerifiedMembersQuery>(request);
  const members = await messagingService.discoverVerifiedMembers(
    currentUser(request),
    query.q ?? null,
    query.country ?? null,
    query.city ?? null,
    query.profession ?? null,
    query.page,
    query.limit ?? 20,
  );
  response.json(success(members, 'Verified members retrieved'));
});

export const getUnreadMessageCount = asyncHandler(async (request: Request, response: Response) => {
  const count = await messagingService.getUnreadMessageCount(currentUser(request));
  response.json(success({ count }, 'Unread message count retrieved'));
});

export const setConversationFavourite = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as { favourite: boolean };
  const result = await messagingService.setConversationFavourite(
    currentUser(request),
    idOf(request),
    input.favourite,
  );
  response.json(success(result, 'Favourite setting updated'));
});

export const setConversationArchived = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as { archived: boolean };
  const result = await messagingService.setConversationArchived(
    currentUser(request),
    idOf(request),
    input.archived,
  );
  response.json(success(result, 'Archive setting updated'));
});

export const toggleMessageReaction = asyncHandler(async (request: Request, response: Response) => {
  const { messageId } = request.params as { messageId: string };
  const input = request.body as { emoji: string };
  const reactions = await messagingService.toggleMessageReaction(
    currentUser(request),
    messageId,
    input.emoji,
  );
  response.json(success(reactions, 'Reaction updated'));
});
