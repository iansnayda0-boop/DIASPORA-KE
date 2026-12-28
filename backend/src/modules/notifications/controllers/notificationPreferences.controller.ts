import type { Request, Response } from 'express';
import { success } from '../../../utils/apiResponse.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { AppError } from '../../../utils/AppError.js';
import * as notificationService from '../services/notification.service.js';
import type { NotificationPreferencesUpdateInput } from '../notification.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

export const getPreferences = asyncHandler(async (request: Request, response: Response) => {
  const preferences = await notificationService.getNotificationPreferences(currentUser(request));
  response.json(success(preferences, 'Notification preferences retrieved'));
});

export const updatePreferences = asyncHandler(async (request: Request, response: Response) => {
  const input = request.body as NotificationPreferencesUpdateInput;
  const preferences = await notificationService.updateNotificationPreferences(
    currentUser(request),
    input,
  );
  response.json(success(preferences, 'Notification preferences saved'));
});
