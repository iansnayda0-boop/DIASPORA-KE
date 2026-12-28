import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as safetyService from './safety.service.js';
import type {
  BlockListQuery,
  BlockUserInput,
  MyReportsQuery,
  SubmitReportInput,
} from './safety.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

function queryOf<T>(request: Request): T {
  return request.validatedQuery as T;
}

export const blockUser = asyncHandler(async (request: Request, response: Response) => {
  const result = await safetyService.blockUser(
    currentUser(request),
    request.body as BlockUserInput,
  );
  response.status(201).json(success(result, 'Member blocked'));
});

export const unblockUser = asyncHandler(async (request: Request, response: Response) => {
  const { userId } = request.params as { userId: string };
  const result = await safetyService.unblockUser(currentUser(request), userId);
  response.json(success(result, 'Member unblocked'));
});

export const listBlocked = asyncHandler(async (request: Request, response: Response) => {
  const result = await safetyService.listBlockedUsers(
    currentUser(request),
    queryOf<BlockListQuery>(request),
  );
  response.json(success(result, 'Blocked members retrieved'));
});

export const submitReport = asyncHandler(async (request: Request, response: Response) => {
  const report = await safetyService.submitReport(
    currentUser(request),
    request.body as SubmitReportInput,
  );
  response.status(201).json(success(report, 'Report submitted'));
});

export const myReports = asyncHandler(async (request: Request, response: Response) => {
  const result = await safetyService.myReports(
    currentUser(request),
    queryOf<MyReportsQuery>(request),
  );
  response.json(success(result, 'Reports retrieved'));
});
