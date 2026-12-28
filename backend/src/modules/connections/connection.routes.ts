import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  connectionIdSchema,
  connectionListQuerySchema,
  connectionSuggestionsQuerySchema,
  connectionUserIdSchema,
  sendConnectionRequestSchema,
} from './connection.validation.js';
import {
  acceptRequest,
  cancelRequest,
  connectionStatus,
  listConnections,
  listReceived,
  listSent,
  listSuggestions,
  removeConnection,
  rejectRequest,
  sendRequest,
} from './connection.controller.js';

export const connectionRouter = Router();

connectionRouter.use(authenticate());

connectionRouter.get('/', validateQuery(connectionListQuerySchema), listConnections);
connectionRouter.get('/suggestions', validateQuery(connectionSuggestionsQuerySchema), listSuggestions);

connectionRouter.get(
  '/status/:userId',
  validateParams(connectionUserIdSchema),
  connectionStatus,
);

connectionRouter.post(
  '/requests',
  requireVerifiedEmail(),
  validateBody(sendConnectionRequestSchema),
  sendRequest,
);

connectionRouter.get(
  '/requests/received',
  validateQuery(connectionListQuerySchema),
  listReceived,
);

connectionRouter.get(
  '/requests/sent',
  validateQuery(connectionListQuerySchema),
  listSent,
);

connectionRouter.patch(
  '/requests/:id/accept',
  requireVerifiedEmail(),
  validateParams(connectionIdSchema),
  acceptRequest,
);

connectionRouter.patch(
  '/requests/:id/reject',
  requireVerifiedEmail(),
  validateParams(connectionIdSchema),
  rejectRequest,
);

connectionRouter.delete(
  '/requests/:id',
  requireVerifiedEmail(),
  validateParams(connectionIdSchema),
  cancelRequest,
);

connectionRouter.delete(
  '/:id',
  requireVerifiedEmail(),
  validateParams(connectionIdSchema),
  removeConnection,
);
