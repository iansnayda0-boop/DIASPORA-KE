import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as statusService from './status.service.js';
import * as videoJobService from './statusVideoJob.service.js';
import type {
  CreateStatusInput,
  CreateStatusVideoJobInput,
  StatusReactionInput,
  StatusReplyInput,
  UpdateStatusPrivacyInput,
} from './status.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

function idOf(request: Request): string {
  return (request.params as { id: string }).id;
}

export const listStatuses = asyncHandler(async (request: Request, response: Response) => {
  const feed = await statusService.listFeed(currentUser(request));
  response.json(success(feed, 'Status updates retrieved'));
});

export const getStatusUnreadCount = asyncHandler(async (request: Request, response: Response) => {
  const count = await statusService.getUnreadCount(currentUser(request));
  response.json(success({ count }, 'Status unread count retrieved'));
});

export const getStatus = asyncHandler(async (request: Request, response: Response) => {
  const item = await statusService.getStatus(currentUser(request), idOf(request));
  response.json(success(item, 'Status retrieved'));
});

export const getStatusMedia = asyncHandler(async (request: Request, response: Response) => {
  const media = await statusService.getStatusMedia(currentUser(request), idOf(request));
  response.json(success(media, 'Status media link created'));
});

export const publishStatus = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as CreateStatusInput;
  const item = await statusService.publishStatus(currentUser(request), input);
  response.status(201).json(success(item, 'Status published'));
});

export const deleteStatus = asyncHandler(async (request: Request, response: Response) => {
  const result = await statusService.deleteStatus(currentUser(request), idOf(request));
  response.json(success(result, 'Status removed'));
});

export const recordStatusView = asyncHandler(async (request: Request, response: Response) => {
  const result = await statusService.recordView(currentUser(request), idOf(request));
  response.json(success(result, 'View recorded'));
});

export const toggleStatusReaction = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as StatusReactionInput;
  const result = await statusService.toggleReaction(currentUser(request), idOf(request), input);
  response.json(success(result, 'Reaction updated'));
});

export const getStatusViewers = asyncHandler(async (request: Request, response: Response) => {
  const result = await statusService.getViewers(currentUser(request), idOf(request));
  response.json(success(result, 'Status viewers retrieved'));
});

export const replyToStatus = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as StatusReplyInput;
  const result = await statusService.replyToStatus(currentUser(request), idOf(request), input);
  response.status(201).json(success(result, 'Reply sent in Messages'));
});

export const getStatusPrivacy = asyncHandler(async (request: Request, response: Response) => {
  const privacy = await statusService.getPrivacy(currentUser(request));
  response.json(success(privacy, 'Status privacy retrieved'));
});

export const updateStatusPrivacy = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as UpdateStatusPrivacyInput;
  const privacy = await statusService.updatePrivacy(currentUser(request), input);
  response.json(success(privacy, 'Status privacy saved'));
});

export const getStatusReadiness = asyncHandler(async (request: Request, response: Response) => {
  const readiness = await statusService.checkReadiness(currentUser(request));
  response.json(success(readiness, 'Status readiness checked'));
});

/** Creates a background video convert/trim job. Returns at once with a job id. */
export const createStatusVideoJob = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as CreateStatusVideoJobInput;
  const job = await videoJobService.createStatusVideoJob(currentUser(request), input);
  response.status(202).json(success(job, 'Video processing started'));
});

export const getStatusVideoJob = asyncHandler(async (request: Request, response: Response) => {
  const job = await videoJobService.getStatusVideoJob(currentUser(request), idOf(request));
  response.json(success(job, 'Video processing status retrieved'));
});

export const cancelStatusVideoJob = asyncHandler(async (request: Request, response: Response) => {
  const job = await videoJobService.cancelStatusVideoJob(currentUser(request), idOf(request));
  response.json(success(job, 'Video processing cancelled'));
});
