import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as profileService from './profile.service.js';
import type {
  AvatarPathInput,
  UpdateInterestsInput,
  UpdatePrivacyInput,
  UpdateProfileInput,
} from './profile.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

export const getMyProfile = asyncHandler(async (request: Request, response: Response) => {
  const profile = await profileService.getOwnProfile(currentUser(request));
  response.json(success(profile, 'Your profile'));
});

export const updateMyProfile = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as UpdateProfileInput;
  const profile = await profileService.updateProfile(currentUser(request), input);
  response.json(success(profile, 'Profile updated successfully'));
});

export const updateMyInterests = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as UpdateInterestsInput;
  const profile = await profileService.setInterests(currentUser(request), input);
  response.json(success(profile, 'Interests updated successfully'));
});

export const updateMyPrivacy = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as UpdatePrivacyInput;
  const profile = await profileService.updatePrivacy(currentUser(request), input);
  response.json(success(profile, 'Privacy settings updated successfully'));
});

export const getProfileById = asyncHandler(async (request: Request, response: Response) => {
  const { id } = request.params as { id: string };
  const profile = await profileService.getVisibleProfile(currentUser(request), id);
  response.json(success(profile, 'Profile'));
});

export const setMyAvatar = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as AvatarPathInput;
  const profile = await profileService.setAvatar(currentUser(request), input.path);
  response.json(success(profile, 'Profile picture updated successfully'));
});

export const removeMyAvatar = asyncHandler(async (request: Request, response: Response) => {
  const profile = await profileService.clearAvatar(currentUser(request));
  response.json(success(profile, 'Profile picture removed successfully'));
});

export const getInterests = asyncHandler(async (_request: Request, response: Response) => {
  const interests = await profileService.listInterests();
  response.json(success(interests, 'Interests'));
});
