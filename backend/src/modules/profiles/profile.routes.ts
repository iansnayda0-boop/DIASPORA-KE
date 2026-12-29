import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { validateBody, validateParams } from '../../middleware/validateRequest.js';
import {
  avatarPathSchema,
  profileIdSchema,
  updateInterestsSchema,
  updatePrivacySchema,
  updateProfileSchema,
} from './profile.validation.js';
import {
  getInterests,
  getMyProfile,
  getProfileById,
  removeMyAvatar,
  setMyAvatar,
  updateMyInterests,
  updateMyPrivacy,
  updateMyProfile,
} from './profile.controller.js';

/** Everything here needs a valid Supabase access token. */
export const profilesRouter = Router();

profilesRouter.use(authenticate());

profilesRouter.get('/me', getMyProfile);
profilesRouter.patch(
  '/me',
  requireVerifiedEmail(),
  validateBody(updateProfileSchema),
  updateMyProfile,
);
profilesRouter.put(
  '/me/interests',
  requireVerifiedEmail(),
  validateBody(updateInterestsSchema),
  updateMyInterests,
);
profilesRouter.patch(
  '/me/privacy',
  requireVerifiedEmail(),
  validateBody(updatePrivacySchema),
  updateMyPrivacy,
);
profilesRouter.put(
  '/me/avatar',
  requireVerifiedEmail(),
  validateBody(avatarPathSchema),
  setMyAvatar,
);
profilesRouter.delete('/me/avatar', requireVerifiedEmail(), removeMyAvatar);
profilesRouter.get('/:id', validateParams(profileIdSchema), getProfileById);

/** Reference data. Readable without a token so the register form can load it. */
export const interestsRouter = Router();

interestsRouter.get('/', getInterests);
