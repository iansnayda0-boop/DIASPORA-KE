import { z } from 'zod';
import {
  CONVERSATION_PAGE_SIZE,
  MESSAGE_MAX_LENGTH,
  MESSAGE_PAGE_SIZE,
} from './messaging.types.js';

export const startConversationSchema = z
  .object({
    recipientId: z.uuid('Choose a valid member'),
  })
  .strict();

export type StartConversationInput = z.infer<typeof startConversationSchema>;

export const conversationIdSchema = z.object({
  id: z.uuid('The conversation id is not valid'),
});

export const messageParamsSchema = z.object({
  id: z.uuid('The conversation id is not valid'),
  messageId: z.uuid('The message id is not valid'),
});

export const sendMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, 'Write a message before you send')
      .max(MESSAGE_MAX_LENGTH, `A message can hold at most ${MESSAGE_MAX_LENGTH} characters`),
  })
  .strict();

export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const conversationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(CONVERSATION_PAGE_SIZE),
});

export type ConversationListQuery = z.infer<typeof conversationListQuerySchema>;

export const messageListQuerySchema = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
  beforeId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(MESSAGE_PAGE_SIZE),
});

export type MessageListQuery = z.infer<typeof messageListQuerySchema>;
