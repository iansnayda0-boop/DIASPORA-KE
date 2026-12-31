import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { requireMessagePermission, requireActiveAccount } from '../../middleware/accountStatus.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import { MESSAGE_RATE_LIMIT } from './messaging.types.js';
import {
  addAttachmentSchema,
  conversationIdSchema,
  conversationListQuerySchema,
  editMessageSchema,
  messageListQuerySchema,
  messageReactionsQuerySchema,
  messageIdParamsSchema,
  messageParamsSchema,
  sendMessageSchema,
  setArchiveSchema,
  setFavouriteSchema,
  startConversationSchema,
  toggleReactionSchema,
  updatePrivacySchema,
  verifiedMembersQuerySchema,
} from './messaging.validation.js';
import {
  addAttachment,
  deleteMessage,
  discoverVerifiedMembers,
  editMessage,
  getConversation,
  getMessageReads,
  getMessageReactions,
  getUnreadMessageCount,
  getMessagingPrivacy,
  listConversations,
  listMessages,
  markMessageRead,
  markRead,
  sendMessage,
  setConversationArchived,
  setConversationFavourite,
  startConversation,
  toggleMessageReaction,
  updateMessagingPrivacy,
  updatePresence,
} from './messaging.controller.js';

export const messagingRouter = Router();

messagingRouter.use(authenticate());

messagingRouter.get('/', validateQuery(conversationListQuerySchema), listConversations);
messagingRouter.get(
  '/verified-members',
  requireVerifiedEmail(),
  validateQuery(verifiedMembersQuerySchema),
  discoverVerifiedMembers,
);
messagingRouter.get('/privacy', requireVerifiedEmail(), getMessagingPrivacy);
messagingRouter.get('/unread-count', requireVerifiedEmail(), getUnreadMessageCount);

messagingRouter.post(
  '/',
  requireVerifiedEmail(),
  requireActiveAccount(),
  validateBody(startConversationSchema),
  startConversation,
);

messagingRouter.get('/:id', validateParams(conversationIdSchema), getConversation);

messagingRouter.get(
  '/:id/messages',
  validateParams(conversationIdSchema),
  validateQuery(messageListQuerySchema),
  listMessages,
);

messagingRouter.post(
  '/:id/messages',
  requireVerifiedEmail(),
  requireMessagePermission(),
  rateLimit({
    ...MESSAGE_RATE_LIMIT,
    key: (request) => request.auth?.id ?? request.ip ?? 'unknown',
    message: 'You are sending messages too quickly. Wait a moment and try again.',
  }),
  validateParams(conversationIdSchema),
  validateBody(sendMessageSchema),
  sendMessage,
);

messagingRouter.patch(
  '/:id/read',
  requireVerifiedEmail(),
  validateParams(conversationIdSchema),
  markRead,
);

messagingRouter.patch(
  '/:id/favourite',
  requireVerifiedEmail(),
  validateParams(conversationIdSchema),
  validateBody(setFavouriteSchema),
  setConversationFavourite,
);

messagingRouter.patch(
  '/:id/archive',
  requireVerifiedEmail(),
  validateParams(conversationIdSchema),
  validateBody(setArchiveSchema),
  setConversationArchived,
);

messagingRouter.delete(
  '/:id/messages/:messageId',
  requireVerifiedEmail(),
  validateParams(messageParamsSchema),
  deleteMessage,
);

messagingRouter.patch(
  '/:id/messages/:messageId',
  requireVerifiedEmail(),
  validateParams(messageParamsSchema),
  validateBody(editMessageSchema),
  editMessage,
);

// Read receipts
messagingRouter.post(
  '/messages/:messageId/read',
  requireVerifiedEmail(),
  validateParams(messageIdParamsSchema),
  markMessageRead,
);

messagingRouter.get(
  '/messages/:messageId/reads',
  requireVerifiedEmail(),
  validateParams(messageIdParamsSchema),
  getMessageReads,
);

messagingRouter.get(
  '/messages/reactions',
  requireVerifiedEmail(),
  validateQuery(messageReactionsQuerySchema),
  getMessageReactions,
);

messagingRouter.post(
  '/messages/:messageId/reactions',
  requireVerifiedEmail(),
  validateParams(messageIdParamsSchema),
  validateBody(toggleReactionSchema),
  toggleMessageReaction,
);

// Attachments
messagingRouter.post(
  '/:id/messages/attachments',
  requireVerifiedEmail(),
  requireMessagePermission(),
  validateParams(conversationIdSchema),
  validateBody(addAttachmentSchema),
  addAttachment,
);

// Messaging privacy
messagingRouter.patch(
  '/privacy/me',
  requireVerifiedEmail(),
  validateBody(updatePrivacySchema),
  updateMessagingPrivacy,
);

// Presence
messagingRouter.post(
  '/presence',
  requireVerifiedEmail(),
  updatePresence,
);
