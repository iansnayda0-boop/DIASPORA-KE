import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { requireActiveAccount } from '../../middleware/accountStatus.js';
import { authorizePermission } from '../../middleware/authorize.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  assignReportSchema,
  moderationActionSchema,
  moderationActionsQuerySchema,
  moderationEventParamsSchema,
  moderationEventVisibilitySchema,
  moderationNoteSchema,
  moderationQueueQuerySchema,
  reportIdSchema,
  restrictionIdSchema,
  setReportStatusSchema,
} from './moderation.validation.js';
import {
  actionHistory,
  addNote,
  assignReport,
  getReport,
  getStats,
  hideEvent,
  listReports,
  performAction,
  restoreEvent,
  revokeRestriction,
  setStatus,
} from './moderation.controller.js';

export const moderationRouter = Router();

// Every route below is moderator-only. Frontend routing is not a control.
moderationRouter.use(authenticate(), authorizePermission('reports.manage'));

moderationRouter.get('/reports', validateQuery(moderationQueueQuerySchema), listReports);
moderationRouter.get('/reports/:id', validateParams(reportIdSchema), getReport);
moderationRouter.patch(
  '/reports/:id/assign',
  requireVerifiedEmail(),
  requireActiveAccount(),
  validateParams(reportIdSchema),
  validateBody(assignReportSchema),
  assignReport,
);
moderationRouter.patch(
  '/reports/:id/status',
  requireVerifiedEmail(),
  requireActiveAccount(),
  validateParams(reportIdSchema),
  validateBody(setReportStatusSchema),
  setStatus,
);
moderationRouter.post(
  '/reports/:id/actions',
  requireVerifiedEmail(),
  requireActiveAccount(),
  validateParams(reportIdSchema),
  validateBody(moderationActionSchema),
  performAction,
);
moderationRouter.post(
  '/reports/:id/notes',
  requireVerifiedEmail(),
  requireActiveAccount(),
  validateParams(reportIdSchema),
  validateBody(moderationNoteSchema),
  addNote,
);

moderationRouter.post(
  '/events/:id/hide',
  requireVerifiedEmail(),
  requireActiveAccount(),
  validateParams(moderationEventParamsSchema),
  validateBody(moderationEventVisibilitySchema),
  hideEvent,
);
moderationRouter.post(
  '/events/:id/restore',
  requireVerifiedEmail(),
  requireActiveAccount(),
  validateParams(moderationEventParamsSchema),
  validateBody(moderationEventVisibilitySchema),
  restoreEvent,
);

moderationRouter.get('/stats', getStats);
moderationRouter.get('/actions', validateQuery(moderationActionsQuerySchema), actionHistory);
moderationRouter.post(
  '/restrictions/:id/revoke',
  requireVerifiedEmail(),
  requireActiveAccount(),
  validateParams(restrictionIdSchema),
  revokeRestriction,
);
