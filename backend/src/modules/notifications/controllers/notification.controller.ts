import type { Request, Response } from 'express';
import { success } from '../../../utils/apiResponse.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { AppError } from '../../../utils/AppError.js';
import * as notificationService from '../services/notification.service.js';
import type { NotificationListQuery } from '../notification.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

function idOf(request: Request): string {
  return (request.params as { id: string }).id;
}

export const listNotifications = asyncHandler(async (request: Request, response: Response) => {
  const query = (request.validatedQuery ?? {}) as NotificationListQuery;
  const page = await notificationService.listNotifications(currentUser(request), query);
  response.json(success(page, 'Notifications retrieved'));
});

export const unreadCount = asyncHandler(async (request: Request, response: Response) => {
  const count = await notificationService.getUnreadCount(currentUser(request));
  response.json(success(count, 'Unread count retrieved'));
});

export const unreadCounts = asyncHandler(async (request: Request, response: Response) => {
  const counts = await notificationService.getUnreadCounts(currentUser(request));
  response.json(success(counts, 'Unread counts retrieved'));
});

export const getNotification = asyncHandler(async (request: Request, response: Response) => {
  const notification = await notificationService.getNotification(currentUser(request), idOf(request));
  response.json(success(notification, 'Notification retrieved'));
});

export const markRead = asyncHandler(async (request: Request, response: Response) => {
  const notification = await notificationService.markNotificationRead(
    currentUser(request),
    idOf(request),
  );
  response.json(success(notification, 'Notification marked as read'));
});

export const markUnread = asyncHandler(async (request: Request, response: Response) => {
  const notification = await notificationService.markNotificationUnread(
    currentUser(request),
    idOf(request),
  );
  response.json(success(notification, 'Notification marked as unread'));
});

export const clearAll = asyncHandler(async (request: Request, response: Response) => {
  const result = await notificationService.clearNotifications(currentUser(request));
  response.json(success(result, 'Notifications cleared'));
});

export const markAllRead = asyncHandler(async (request: Request, response: Response) => {
  const result = await notificationService.markAllNotificationsRead(currentUser(request));
  response.json(success(result, 'All notifications marked as read'));
});

export const deleteNotification = asyncHandler(async (request: Request, response: Response) => {
  const result = await notificationService.deleteNotification(currentUser(request), idOf(request));
  response.json(success(result, 'Notification removed'));
});
