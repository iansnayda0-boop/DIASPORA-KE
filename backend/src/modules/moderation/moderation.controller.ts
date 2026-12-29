import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as moderationService from './moderation.service.js';
import type {
  AssignReportInput,
  ModerationActionInput,
  ModerationActionsQuery,
  ModerationEventVisibilityInput,
  ModerationNoteInput,
  ModerationQueueQuery,
  SetReportStatusInput,
} from './moderation.validation.js';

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

export const listReports = asyncHandler(async (request: Request, response: Response) => {
  const page = await moderationService.listReports(
    currentUser(request),
    queryOf<ModerationQueueQuery>(request),
  );
  response.json(success(page, 'Reports retrieved'));
});

export const getReport = asyncHandler(async (request: Request, response: Response) => {
  const detail = await moderationService.getReportDetail(currentUser(request), idOf(request));
  response.json(success(detail, 'Report retrieved'));
});

export const assignReport = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as AssignReportInput;
  await moderationService.assignReport(
    currentUser(request),
    idOf(request),
    input.moderatorId ?? currentUser(request).id,
  );
  const detail = await moderationService.getReportDetail(currentUser(request), idOf(request));
  response.json(success(detail, 'Report assigned'));
});

export const setStatus = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as SetReportStatusInput;
  await moderationService.setReportStatus(currentUser(request), idOf(request), input.status);
  const detail = await moderationService.getReportDetail(currentUser(request), idOf(request));
  response.json(success(detail, 'Report status changed'));
});

export const performAction = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as ModerationActionInput;
  await moderationService.performAction(currentUser(request), idOf(request), input);
  const detail = await moderationService.getReportDetail(currentUser(request), idOf(request));
  response.status(201).json(success(detail, 'Moderation action recorded'));
});

export const addNote = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as ModerationNoteInput;
  await moderationService.addNote(currentUser(request), idOf(request), input.note);
  const detail = await moderationService.getReportDetail(currentUser(request), idOf(request));
  response.status(201).json(success(detail, 'Note saved'));
});

export const getStats = asyncHandler(async (request: Request, response: Response) => {
  const stats = await moderationService.stats(currentUser(request));
  response.json(success(stats, 'Moderation statistics retrieved'));
});

export const actionHistory = asyncHandler(async (request: Request, response: Response) => {
  const page = await moderationService.actionHistory(
    currentUser(request),
    queryOf<ModerationActionsQuery>(request),
  );
  response.json(success(page, 'Moderation history retrieved'));
});

export const hideEvent = asyncHandler(async (request: Request, response: Response) => {
  const { reason } = request.body as ModerationEventVisibilityInput;
  const result = await moderationService.setEventHidden(currentUser(request), idOf(request), true, reason);
  response.json(success(result, 'Event hidden from public view'));
});

export const restoreEvent = asyncHandler(async (request: Request, response: Response) => {
  const { reason } = request.body as ModerationEventVisibilityInput;
  const result = await moderationService.setEventHidden(currentUser(request), idOf(request), false, reason);
  response.json(success(result, 'Event restored'));
});

export const revokeRestriction = asyncHandler(async (request: Request, response: Response) => {
  await moderationService.revokeRestriction(currentUser(request), idOf(request));
  response.json(success({ id: idOf(request) }, 'Restriction removed'));
});
