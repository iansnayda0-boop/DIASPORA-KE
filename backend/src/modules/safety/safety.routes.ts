import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { requireActiveAccount } from '../../middleware/accountStatus.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  blockListQuerySchema,
  blockedUserIdSchema,
  blockUserSchema,
  myReportsQuerySchema,
  submitReportSchema,
} from './safety.validation.js';
import {
  blockUser,
  listBlocked,
  myReports,
  submitReport,
  unblockUser,
} from './safety.controller.js';

export const blockRouter = Router();
export const reportRouter = Router();

blockRouter.use(authenticate());
blockRouter.get('/', validateQuery(blockListQuerySchema), listBlocked);
blockRouter.post(
  '/',
  requireVerifiedEmail(),
  requireActiveAccount(),
  rateLimit({
    windowMs: 60_000,
    max: 20,
    key: (request) => request.auth?.id ?? request.ip ?? 'unknown',
    message: 'Too many block changes. Wait a moment and try again.',
  }),
  validateBody(blockUserSchema),
  blockUser,
);
blockRouter.delete(
  '/:userId',
  requireVerifiedEmail(),
  validateParams(blockedUserIdSchema),
  unblockUser,
);

reportRouter.use(authenticate());
reportRouter.get('/me', validateQuery(myReportsQuerySchema), myReports);
reportRouter.post(
  '/',
  requireVerifiedEmail(),
  requireActiveAccount(),
  rateLimit({
    windowMs: 60 * 60_000,
    max: 10,
    key: (request) => request.auth?.id ?? request.ip ?? 'unknown',
    message: 'You have sent several reports. Wait before you send another.',
  }),
  validateBody(submitReportSchema),
  submitReport,
);
