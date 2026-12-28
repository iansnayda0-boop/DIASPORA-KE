import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as communityService from './community.service.js';
import * as eventService from '../events/event.service.js';
import type { EventQuery } from '../events/event.validation.js';
import type {
  CommunityImageInput,
  CommunityQuery,
  CreateCommunityInput,
  MemberRoleInput,
  MembersQuery,
  ReviewMembershipInput,
  TransferOwnershipInput,
  UpdateCommunityInput,
} from './community.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

function queryOf<T>(request: Request): T {
  return request.validatedQuery as T;
}

function idOf(request: Request): string {
  return (request.params as { id: string }).id;
}

export const listCommunities = asyncHandler(async (request: Request, response: Response) => {
  const page = await communityService.listCommunities(
    currentUser(request),
    queryOf<CommunityQuery>(request),
  );
  response.json(success(page, 'Communities retrieved successfully'));
});

export const getMyCommunities = asyncHandler(async (request: Request, response: Response) => {
  const view = await communityService.listMyCommunities(currentUser(request));
  response.json(success(view, 'Your communities'));
});

export const getCategories = asyncHandler(async (request: Request, response: Response) => {
  const categories = await communityService.listCategories(currentUser(request));
  response.json(success(categories, 'Community categories'));
});

export const getAudiences = asyncHandler(async (request: Request, response: Response) => {
  const audiences = await communityService.listAudiences(currentUser(request));
  response.json(success(audiences, 'Community audiences'));
});


export const getCountries = asyncHandler(async (request: Request, response: Response) => {
  const countries = await communityService.listCountries(currentUser(request));
  response.json(success(countries, 'Community countries'));
});

export const getCities = asyncHandler(async (request: Request, response: Response) => {
  const { country } = queryOf<{ country?: string }>(request);
  const cities = await communityService.listCities(currentUser(request), country);
  response.json(success(cities, 'Community cities'));
});

export const createCommunity = asyncHandler(async (request: Request, response: Response) => {
  const community = await communityService.createCommunity(
    currentUser(request),
    request.body as CreateCommunityInput,
  );
  response.status(201).json(success(community, 'Community created successfully'));
});

export const getCommunity = asyncHandler(async (request: Request, response: Response) => {
  const community = await communityService.getCommunity(currentUser(request), idOf(request));
  response.json(success(community, 'Community details'));
});

export const getRelatedCommunities = asyncHandler(async (request: Request, response: Response) => {
  const communities = await communityService.getRelated(currentUser(request), idOf(request));
  response.json(success(communities, 'Related communities'));
});

export const updateCommunity = asyncHandler(async (request: Request, response: Response) => {
  const community = await communityService.updateCommunity(
    currentUser(request),
    idOf(request),
    request.body as UpdateCommunityInput,
  );
  response.json(success(community, 'Community updated successfully'));
});

export const getMembers = asyncHandler(async (request: Request, response: Response) => {
  const page = await communityService.listMembers(
    currentUser(request),
    idOf(request),
    queryOf<MembersQuery>(request),
  );
  response.json(success(page, 'Community members'));
});

export const getRequests = asyncHandler(async (request: Request, response: Response) => {
  const query = queryOf<MembersQuery>(request);
  const page = await communityService.listMembers(currentUser(request), idOf(request), {
    ...query,
    status: 'PENDING',
  });
  response.json(success(page, 'Membership requests'));
});

export const joinCommunity = asyncHandler(async (request: Request, response: Response) => {
  const community = await communityService.joinCommunity(currentUser(request), idOf(request));
  const message =
    community.viewer.status === 'PENDING'
      ? 'Your request was sent. An organiser will review it.'
      : 'You joined the community.';
  response.json(success(community, message));
});

export const cancelRequest = asyncHandler(async (request: Request, response: Response) => {
  const community = await communityService.cancelRequest(currentUser(request), idOf(request));
  response.json(success(community, 'Your request was cancelled'));
});

export const leaveCommunity = asyncHandler(async (request: Request, response: Response) => {
  const community = await communityService.leaveCommunity(currentUser(request), idOf(request));
  response.json(success(community, 'You left the community'));
});

export const reviewRequest = asyncHandler(async (request: Request, response: Response) => {
  const { membershipId } = request.params as { id: string; membershipId: string };
  const { decision } = request.body as ReviewMembershipInput;
  const result = await communityService.reviewRequest(
    currentUser(request),
    idOf(request),
    membershipId,
    decision,
  );
  response.json(
    success(
      result,
      decision === 'APPROVED' ? 'Membership request approved' : 'Membership request rejected',
    ),
  );
});

export const setMemberRole = asyncHandler(async (request: Request, response: Response) => {
  const { membershipId } = request.params as { id: string; membershipId: string };
  const { role } = request.body as MemberRoleInput;
  const result = await communityService.setMemberRole(
    currentUser(request),
    idOf(request),
    membershipId,
    role,
  );
  response.json(success(result, 'Member role updated'));
});

export const removeMember = asyncHandler(async (request: Request, response: Response) => {
  const { membershipId } = request.params as { id: string; membershipId: string };
  const result = await communityService.removeMember(
    currentUser(request),
    idOf(request),
    membershipId,
  );
  response.json(success(result, 'Member removed'));
});

export const transferOwnership = asyncHandler(async (request: Request, response: Response) => {
  const { userId } = request.body as TransferOwnershipInput;
  const community = await communityService.transferOwnership(
    currentUser(request),
    idOf(request),
    userId,
  );
  response.json(success(community, 'Ownership transferred'));
});

export const setImage = asyncHandler(async (request: Request, response: Response) => {
  const community = await communityService.setCommunityImage(
    currentUser(request),
    idOf(request),
    request.body as CommunityImageInput,
  );
  response.json(success(community, 'Community image saved'));
});

export const removeImage = asyncHandler(async (request: Request, response: Response) => {
  const { kind } = queryOf<{ kind: 'avatar' | 'cover' }>(request);
  const community = await communityService.removeCommunityImage(
    currentUser(request),
    idOf(request),
    kind,
  );
  response.json(success(community, 'Community image removed'));
});

export const getRecommendedCommunities = asyncHandler(async (_request: Request, response: Response) => {
  const communities = await communityService.getRecommended(currentUser(_request));
  response.json(success(communities, 'Recommended communities'));
});

export const inviteCommunityMember = asyncHandler(async (request: Request, response: Response) => {
  const body = request.body as { username: string };
  const result = await communityService.inviteMember(currentUser(request), idOf(request), body.username);
  response.status(201).json(success(result, 'Invitation sent'));
});

export const listCommunityInvitations = asyncHandler(async (request: Request, response: Response) => {
  const result = await communityService.listInvitations(currentUser(request), idOf(request));
  response.json(success(result, 'Community invitations'));
});

export const acceptCommunityInvitation = asyncHandler(async (request: Request, response: Response) => {
  const community = await communityService.acceptInvitation(currentUser(request), idOf(request));
  response.json(success(community, 'Invitation accepted'));
});

export const declineCommunityInvitation = asyncHandler(async (request: Request, response: Response) => {
  await communityService.declineInvitation(currentUser(request), idOf(request));
  response.json(success(null, 'Invitation declined'));
});

export const listCommunityEvents = asyncHandler(async (request: Request, response: Response) => {
  const page = await eventService.listCommunityEvents(
    currentUser(request),
    idOf(request),
    queryOf<EventQuery>(request),
  );
  response.json(success(page, 'Community events'));
});
