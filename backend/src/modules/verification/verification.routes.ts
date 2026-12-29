import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  languagePreferenceSchema,
  privacySettingsSchema,
  verificationIdSchema,
  verificationListQuerySchema,
  verificationReviewSchema,
  verificationSubmitSchema,
} from './verification.validation.js';
import {
  getLanguagePreferenceHandler,
  getPrivacySettingsHandler,
  listMyVerificationsHandler,
  listVerificationsHandler,
  reviewVerificationHandler,
  submitVerificationHandler,
  updateLanguagePreferenceHandler,
  updatePrivacySettingsHandler,
} from './verification.controller.js';

export const verificationRouter = Router();
verificationRouter.use(authenticate());

verificationRouter.post('/requests', requireVerifiedEmail(), validateBody(verificationSubmitSchema), submitVerificationHandler);
verificationRouter.get('/requests/me', listMyVerificationsHandler);
verificationRouter.get('/requests', validateQuery(verificationListQuerySchema), listVerificationsHandler);
verificationRouter.patch('/requests/:id', requireVerifiedEmail(), validateParams(verificationIdSchema), validateBody(verificationReviewSchema), reviewVerificationHandler);

verificationRouter.get('/privacy', getPrivacySettingsHandler);
verificationRouter.put('/privacy', requireVerifiedEmail(), validateBody(privacySettingsSchema), updatePrivacySettingsHandler);

verificationRouter.get('/language', getLanguagePreferenceHandler);
verificationRouter.put('/language', requireVerifiedEmail(), validateBody(languagePreferenceSchema), updateLanguagePreferenceHandler);
