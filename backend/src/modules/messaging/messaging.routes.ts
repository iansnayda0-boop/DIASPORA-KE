import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { requireMessagePermission, requireActiveAccount } from '../../middleware/accountStatus.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import { MESSAGE_RATE_LIMIT } from './messaging.types.js';
import {
  conversationIdSchema,
  conversationListQuerySchema,
  messageListQuerySchema,
  messageParamsSchema,
  sendMessageSchema,
  startConversationSchema,
} from './messaging.validation.js';
import {
  deleteMessage,
  getConversation,
  listConversations,
  listMessages,
  markRead,
  sendMessage,
  startConversation,
} from './messaging.controller.js';

export const messagingRouter = Router();

messagingRouter.use(authenticate());

messagingRouter.get('/', validateQuery(conversationListQuerySchema), listConversations);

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

messagingRouter.delete(
  '/:id/messages/:messageId',
  requireVerifiedEmail(),
  validateParams(messageParamsSchema),
  deleteMessage,
);
