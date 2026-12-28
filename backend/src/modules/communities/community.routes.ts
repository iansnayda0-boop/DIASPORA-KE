import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  communityCitiesQuerySchema,
  communityIdSchema,
  communityImageQuerySchema,
  communityImageSchema,
  communityMemberParamsSchema,
  communityQuerySchema,
  createCommunitySchema,
  inviteCommunityMemberSchema,
  memberRoleSchema,
  membersQuerySchema,
  reviewMembershipSchema,
  transferOwnershipSchema,
  updateCommunitySchema,
} from './community.validation.js';
import { eventQuerySchema } from '../events/event.validation.js';
import {
  acceptCommunityInvitation,
  cancelRequest,
  createCommunity,
  declineCommunityInvitation,
  getAudiences,
  getCategories,
  getCities,
  getCommunity,
  getCountries,
  getRelatedCommunities,
  getRecommendedCommunities,
  getMembers,
  getMyCommunities,
  inviteCommunityMember,
  listCommunityInvitations,
  getRequests,
  joinCommunity,
  leaveCommunity,
  listCommunities,
  listCommunityEvents,
  removeImage,
  removeMember,
  reviewRequest,
  setImage,
  setMemberRole,
  transferOwnership,
  updateCommunity,
} from './community.controller.js';

/**
 * Community API. Reads need a valid token; writes also need a verified email,
 * so an unconfirmed account cannot create or change anything.
 */
export const communityRouter = Router();

communityRouter.use(authenticate());

// Static paths first, so "me" and "categories" are never read as an id.
communityRouter.get('/me', getMyCommunities);
communityRouter.get('/recommended', getRecommendedCommunities);
communityRouter.get('/categories', getCategories);
communityRouter.get('/audiences', getAudiences);
communityRouter.get('/countries', getCountries);
communityRouter.get('/cities', validateQuery(communityCitiesQuerySchema), getCities);

communityRouter.get('/', validateQuery(communityQuerySchema), listCommunities);
communityRouter.post(
  '/',
  requireVerifiedEmail(),
  validateBody(createCommunitySchema),
  createCommunity,
);

communityRouter.get(
  '/:id/events',
  validateParams(communityIdSchema),
  validateQuery(eventQuerySchema),
  listCommunityEvents,
);

communityRouter.get(
  '/:id/related',
  validateParams(communityIdSchema),
  getRelatedCommunities,
);

communityRouter.post(
  '/:id/invitations',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  validateBody(inviteCommunityMemberSchema),
  inviteCommunityMember,
);

communityRouter.get(
  '/:id/invitations',
  validateParams(communityIdSchema),
  listCommunityInvitations,
);

communityRouter.post(
  '/:id/invitations/accept',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  acceptCommunityInvitation,
);

communityRouter.post(
  '/:id/invitations/decline',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  declineCommunityInvitation,
);

communityRouter.get('/:id', validateParams(communityIdSchema), getCommunity);
communityRouter.patch(
  '/:id',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  validateBody(updateCommunitySchema),
  updateCommunity,
);

communityRouter.get(
  '/:id/members',
  validateParams(communityIdSchema),
  validateQuery(membersQuerySchema),
  getMembers,
);

communityRouter.get(
  '/:id/requests',
  validateParams(communityIdSchema),
  validateQuery(membersQuerySchema),
  getRequests,
);

communityRouter.post(
  '/:id/join',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  joinCommunity,
);

communityRouter.delete(
  '/:id/request',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  cancelRequest,
);

communityRouter.post(
  '/:id/leave',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  leaveCommunity,
);

communityRouter.patch(
  '/:id/requests/:membershipId',
  requireVerifiedEmail(),
  validateParams(communityMemberParamsSchema),
  validateBody(reviewMembershipSchema),
  reviewRequest,
);

communityRouter.patch(
  '/:id/members/:membershipId/role',
  requireVerifiedEmail(),
  validateParams(communityMemberParamsSchema),
  validateBody(memberRoleSchema),
  setMemberRole,
);

communityRouter.delete(
  '/:id/members/:membershipId',
  requireVerifiedEmail(),
  validateParams(communityMemberParamsSchema),
  removeMember,
);

communityRouter.post(
  '/:id/transfer-ownership',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  validateBody(transferOwnershipSchema),
  transferOwnership,
);

communityRouter.put(
  '/:id/image',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  validateBody(communityImageSchema),
  setImage,
);

communityRouter.delete(
  '/:id/image',
  requireVerifiedEmail(),
  validateParams(communityIdSchema),
  validateQuery(communityImageQuerySchema),
  removeImage,
);
