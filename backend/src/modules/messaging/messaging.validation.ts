import { z } from 'zod';
import {
  CONVERSATION_PAGE_SIZE,
  ATTACHMENT_ALLOWED_MIME,
  ATTACHMENT_MAX_SIZE,
  MESSAGE_MAX_LENGTH,
  MESSAGE_PAGE_SIZE,
  MESSAGE_REACTION_EMOJI,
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

export const messageIdParamsSchema = z.object({
  messageId: z.uuid('The message id is not valid'),
});

export const setFavouriteSchema = z
  .object({
    favourite: z.boolean(),
  })
  .strict();

export type SetFavouriteInput = z.infer<typeof setFavouriteSchema>;

export const setArchiveSchema = z
  .object({
    archived: z.boolean(),
  })
  .strict();

export type SetArchiveInput = z.infer<typeof setArchiveSchema>;

export const toggleReactionSchema = z
  .object({
    emoji: z.enum(MESSAGE_REACTION_EMOJI),
  })
  .strict();

export type ToggleReactionInput = z.infer<typeof toggleReactionSchema>;

export const sendMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, 'Write a message before you send')
      .max(MESSAGE_MAX_LENGTH, `A message can hold at most ${MESSAGE_MAX_LENGTH} characters`),
    replyToMessageId: z.uuid().optional(),
    clientMessageId: z.uuid().optional(),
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

export const messageReactionsQuerySchema = z.object({
  messageIds: z.string().min(1).max(1900).transform((value, context) => {
    const ids = value.split(',').map((id) => id.trim()).filter(Boolean);
    if (ids.length === 0 || ids.length > 50) {
      context.addIssue({ code: 'custom', message: 'Choose between 1 and 50 messages' });
      return [];
    }
    return ids;
  }).pipe(z.array(z.uuid()).min(1).max(50)),
});

export type MessageReactionsQuery = z.infer<typeof messageReactionsQuerySchema>;

export const verifiedMembersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  country: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  profession: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type VerifiedMembersQuery = z.infer<typeof verifiedMembersQuerySchema>;

export const updatePrivacySchema = z
  .object({
    whoCanMessage: z.enum(['ALL_ELIGIBLE', 'VERIFIED_ONLY', 'CONNECTIONS_ONLY', 'NOBODY']).optional(),
    showOnlineStatus: z.boolean().optional(),
    showLastSeen: z.boolean().optional(),
    enableReadReceipts: z.boolean().optional(),
    allowAttachments: z.boolean().optional(),
    allowMessageNotifications: z.boolean().optional(),
  })
  .strict();

export type UpdatePrivacyInput = z.infer<typeof updatePrivacySchema>;

export const editMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, 'Write a message before you send')
      .max(MESSAGE_MAX_LENGTH, `A message can hold at most ${MESSAGE_MAX_LENGTH} characters`),
  })
  .strict();

export type EditMessageInput = z.infer<typeof editMessageSchema>;

export const addAttachmentSchema = z
  .object({
    storagePath: z.string().regex(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      'The attachment path is not valid',
    ),
    originalFilename: z.string().trim().min(1).max(255),
    mimeType: z.enum(ATTACHMENT_ALLOWED_MIME),
    fileSize: z.number().int().min(1).max(ATTACHMENT_MAX_SIZE),
    caption: z.string().trim().max(500).optional(),
    replyToMessageId: z.uuid().optional(),
    clientMessageId: z.uuid().optional(),
  })
  .strict();

export type AddAttachmentInput = z.infer<typeof addAttachmentSchema>;
