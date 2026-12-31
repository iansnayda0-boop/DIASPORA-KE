import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { requireActiveAccount } from '../../middleware/accountStatus.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { validateBody, validateParams } from '../../middleware/validateRequest.js';
import { STATUS_RATE_LIMIT } from './status.types.js';
import {
  createStatusSchema,
  createStatusVideoJobSchema,
  statusIdParamsSchema,
  statusReactionSchema,
  statusReplySchema,
  statusVideoJobParamsSchema,
  updateStatusPrivacySchema,
} from './status.validation.js';
import {
  cancelStatusVideoJob,
  createStatusVideoJob,
  deleteStatus,
  getStatus,
  getStatusMedia,
  getStatusPrivacy,
  getStatusReadiness,
  getStatusUnreadCount,
  getStatusViewers,
  getStatusVideoJob,
  listStatuses,
  publishStatus,
  recordStatusView,
  replyToStatus,
  toggleStatusReaction,
  updateStatusPrivacy,
} from './status.controller.js';

export const statusRouter = Router();

statusRouter.use(authenticate(), requireVerifiedEmail());

statusRouter.get('/', listStatuses);
statusRouter.get('/unread-count', getStatusUnreadCount);
statusRouter.get('/readiness', getStatusReadiness);
statusRouter.get('/privacy', getStatusPrivacy);
statusRouter.patch('/privacy', validateBody(updateStatusPrivacySchema), updateStatusPrivacy);

statusRouter.post(
  '/',
  requireActiveAccount(),
  rateLimit({
    ...STATUS_RATE_LIMIT,
    key: (request) => request.auth?.id ?? request.ip ?? 'unknown',
    message: 'You are publishing statuses too quickly. Wait a moment and try again.',
  }),
  validateBody(createStatusSchema),
  publishStatus,
);

// Background video processing. The video is uploaded to private draft storage
// by the browser, then converted or trimmed by the server worker. These
// requests are short JSON calls; no long-running media work happens here.
const videoJobLimit = rateLimit({
  windowMs: 10 * 60_000,
  max: 30,
  key: (request) => request.auth?.id ?? request.ip ?? 'unknown',
  message: 'Too many video processing requests. Wait a moment and try again.',
});

statusRouter.post(
  '/video/jobs',
  requireActiveAccount(),
  videoJobLimit,
  validateBody(createStatusVideoJobSchema),
  createStatusVideoJob,
);
statusRouter.get('/video/jobs/:id', validateParams(statusVideoJobParamsSchema), getStatusVideoJob);
statusRouter.delete(
  '/video/jobs/:id',
  validateParams(statusVideoJobParamsSchema),
  cancelStatusVideoJob,
);

statusRouter.get('/:id/media', validateParams(statusIdParamsSchema), getStatusMedia);
statusRouter.get('/:id', validateParams(statusIdParamsSchema), getStatus);
statusRouter.delete(
  '/:id',
  requireActiveAccount(),
  validateParams(statusIdParamsSchema),
  deleteStatus,
);
statusRouter.post('/:id/view', validateParams(statusIdParamsSchema), recordStatusView);
statusRouter.post(
  '/:id/reactions',
  requireActiveAccount(),
  rateLimit({
    windowMs: 60_000,
    max: 60,
    key: (request) => request.auth?.id ?? request.ip ?? 'unknown',
    message: 'You are reacting too quickly. Wait a moment and try again.',
  }),
  validateParams(statusIdParamsSchema),
  validateBody(statusReactionSchema),
  toggleStatusReaction,
);
statusRouter.get('/:id/viewers', validateParams(statusIdParamsSchema), getStatusViewers);
statusRouter.post(
  '/:id/replies',
  requireActiveAccount(),
  rateLimit({
    windowMs: 60_000,
    max: 20,
    key: (request) => request.auth?.id ?? request.ip ?? 'unknown',
    message: 'You are sending replies too quickly. Wait a moment and try again.',
  }),
  validateParams(statusIdParamsSchema),
  validateBody(statusReplySchema),
  replyToStatus,
);
