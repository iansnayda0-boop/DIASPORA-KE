import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  notificationIdSchema,
  notificationListQuerySchema,
  notificationPreferencesUpdateSchema,
} from './notification.validation.js';
import {
  clearAll,
  deleteNotification,
  getNotification,
  listNotifications,
  markAllRead,
  markRead,
  markUnread,
  unreadCount,
  unreadCounts,
} from './controllers/notification.controller.js';
import {
  getPreferences,
  updatePreferences,
} from './controllers/notificationPreferences.controller.js';

/**
 * Notification API. Ownership comes from the verified token and RLS: the
 * client never sends a user id, and every query filters on the signed-in user.
 */
export const notificationRouter = Router();
notificationRouter.use(authenticate());

notificationRouter.get('/', validateQuery(notificationListQuerySchema), listNotifications);
notificationRouter.get('/unread-count', unreadCount);
notificationRouter.get('/unread-counts', unreadCounts);
notificationRouter.patch('/read-all', markAllRead);
notificationRouter.delete('/clear', clearAll);
notificationRouter.get('/:id', validateParams(notificationIdSchema), getNotification);
notificationRouter.patch('/:id/read', validateParams(notificationIdSchema), markRead);
notificationRouter.patch('/:id/unread', validateParams(notificationIdSchema), markUnread);
notificationRouter.delete('/:id', validateParams(notificationIdSchema), deleteNotification);

export const notificationPreferencesRouter = Router();
notificationPreferencesRouter.use(authenticate());
notificationPreferencesRouter.get('/', getPreferences);
notificationPreferencesRouter.patch('/', validateBody(notificationPreferencesUpdateSchema), updatePreferences);
