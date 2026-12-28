import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as messagingService from './messaging.service.js';
import type {
  ConversationListQuery,
  MessageListQuery,
  SendMessageInput,
  StartConversationInput,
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

export const sendMessage = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as SendMessageInput;
  const message = await messagingService.sendMessage(
    currentUser(request),
    idOf(request),
    input.content,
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
