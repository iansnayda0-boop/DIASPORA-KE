import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as connectionService from './connection.service.js';
import type {
  ConnectionListQuery,
  ConnectionSuggestionsQuery,
  SendConnectionRequestInput,
} from './connection.validation.js';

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

export const listConnections = asyncHandler(async (request: Request, response: Response) => {
  const page = await connectionService.listConnections(
    currentUser(request),
    queryOf<ConnectionListQuery>(request),
  );
  response.json(success(page, 'Connections retrieved successfully'));
});

export const listReceived = asyncHandler(async (request: Request, response: Response) => {
  const query = queryOf<ConnectionListQuery>(request);
  const page = await connectionService.listConnections(currentUser(request), {
    ...query,
    box: 'received',
    status: query.status ?? 'PENDING',
  });
  response.json(success(page, 'Received connection requests'));
});

export const listSent = asyncHandler(async (request: Request, response: Response) => {
  const query = queryOf<ConnectionListQuery>(request);
  const page = await connectionService.listConnections(currentUser(request), {
    ...query,
    box: 'sent',
  });
  response.json(success(page, 'Sent connection requests'));
});

export const listSuggestions = asyncHandler(async (request: Request, response: Response) => {
  const page = await connectionService.listSuggestions(
    currentUser(request),
    queryOf<ConnectionSuggestionsQuery>(request),
  );
  response.json(success(page, 'Suggestions retrieved successfully'));
});

export const connectionStatus = asyncHandler(async (request: Request, response: Response) => {
  const userId = (request.params as { userId: string }).userId;
  const view = await connectionService.connectionStatus(currentUser(request), userId);
  response.json(success(view, 'Connection status'));
});

export const sendRequest = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as SendConnectionRequestInput;
  const result = await connectionService.sendRequest(currentUser(request), input);
  response.status(201).json(success(result, 'Connection request sent'));
});

export const acceptRequest = asyncHandler(async (request: Request, response: Response) => {
  const result = await connectionService.acceptRequest(currentUser(request), idOf(request));
  response.json(success(result, 'Connection request accepted'));
});

export const rejectRequest = asyncHandler(async (request: Request, response: Response) => {
  const result = await connectionService.rejectRequest(currentUser(request), idOf(request));
  response.json(success(result, 'Connection request rejected'));
});

export const cancelRequest = asyncHandler(async (request: Request, response: Response) => {
  const result = await connectionService.cancelRequest(currentUser(request), idOf(request));
  response.json(success(result, 'Connection request cancelled'));
});

export const removeConnection = asyncHandler(async (request: Request, response: Response) => {
  const result = await connectionService.removeConnection(currentUser(request), idOf(request));
  response.json(success(result, 'Connection removed'));
});
