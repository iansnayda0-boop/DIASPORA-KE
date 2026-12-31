import { createUserClient } from '../../../config/supabase.js';
import { AppError } from '../../../utils/AppError.js';
import type { AuthenticatedUser } from '../../../types/auth.js';
import * as repository from '../notification.repository.js';
import {
  readOwnPreferences,
  updateOwnPreferences,
  type PreferencePatch,
} from './notificationPreference.service.js';
import type {
  NotificationPage,
  NotificationPreferencesView,
  NotificationRow,
  NotificationView,
  UnreadCountsView,
  UnreadCountView,
} from '../notification.types.js';
import type { NotificationListQuery } from '../notification.validation.js';

function toView(row: NotificationRow): NotificationView {
  return {
    id: row.id,
    category: row.category,
    type: row.type,
    title: row.title,
    body: row.body,
    linkPath: row.link_path,
    isRead: row.read_at !== null,
    createdAt: row.created_at,
    readAt: row.read_at,
    relatedEntityType: row.related_entity_type,
    relatedEntityId: row.related_entity_id,
  };
}

function notFound(): AppError {
  return AppError.notFound('That notification was not found');
}

export async function listNotifications(
  viewer: AuthenticatedUser,
  query: NotificationListQuery,
): Promise<NotificationPage> {
  const client = createUserClient(viewer.accessToken);
  const result = await repository.listNotifications(client, viewer.id, {
    page: query.page,
    limit: query.limit,
    unreadOnly: query.unread === 'true',
    category: query.category,
  });
  const total = result.total;
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
  return {
    items: result.rows.map(toView),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasMore: query.page < totalPages,
    },
  };
}

export async function getUnreadCount(viewer: AuthenticatedUser): Promise<UnreadCountView> {
  const client = createUserClient(viewer.accessToken);
  return { unreadCount: await repository.unreadCount(client, viewer.id) };
}

export async function getUnreadCounts(viewer: AuthenticatedUser): Promise<UnreadCountsView> {
  const client = createUserClient(viewer.accessToken);
  const result = await repository.unreadCountsByType(client, viewer.id);
  return {
    unreadCount: result.total,
    byCategory: result.byCategory,
    byType: result.byType,
  };
}

export async function getNotification(
  viewer: AuthenticatedUser,
  id: string,
): Promise<NotificationView> {
  const client = createUserClient(viewer.accessToken);
  const row = await repository.findOwnNotification(client, viewer.id, id);
  if (!row) throw notFound();
  return toView(row);
}

export async function markNotificationRead(
  viewer: AuthenticatedUser,
  id: string,
): Promise<NotificationView> {
  const client = createUserClient(viewer.accessToken);
  const existing = await repository.findOwnNotification(client, viewer.id, id);
  if (!existing) throw notFound();
  if (existing.read_at) return toView(existing);

  const updated = await repository.markNotificationRead(client, viewer.id, id);
  if (updated) return toView(updated);

  // A second request may have marked it in the meantime.
  const current = await repository.findOwnNotification(client, viewer.id, id);
  if (!current) throw notFound();
  return toView(current);
}

export async function markNotificationUnread(
  viewer: AuthenticatedUser,
  id: string,
): Promise<NotificationView> {
  const client = createUserClient(viewer.accessToken);
  const existing = await repository.findOwnNotification(client, viewer.id, id);
  if (!existing) throw notFound();
  if (existing.read_at === null) return toView(existing);
  const updated = await repository.markNotificationUnread(client, viewer.id, id);
  if (!updated) throw notFound();
  return toView(updated);
}

export async function clearNotifications(
  viewer: AuthenticatedUser,
): Promise<{ cleared: number; unreadCount: number }> {
  const client = createUserClient(viewer.accessToken);
  const cleared = await repository.clearOwnNotifications(client, viewer.id);
  return { cleared, unreadCount: 0 };
}

export async function markAllNotificationsRead(
  viewer: AuthenticatedUser,
): Promise<{ updated: number; unreadCount: number }> {
  const client = createUserClient(viewer.accessToken);
  const updated = await repository.markAllNotificationsRead(client, viewer.id);
  return { updated, unreadCount: 0 };
}

export async function deleteNotification(
  viewer: AuthenticatedUser,
  id: string,
): Promise<{ id: string }> {
  const client = createUserClient(viewer.accessToken);
  const existing = await repository.findOwnNotification(client, viewer.id, id);
  if (!existing) throw notFound();
  const deleted = await repository.softDeleteNotification(client, viewer.id, id);
  if (!deleted) throw notFound();
  return { id: deleted.id };
}

export async function getNotificationPreferences(
  viewer: AuthenticatedUser,
): Promise<NotificationPreferencesView> {
  return readOwnPreferences(viewer);
}

export async function updateNotificationPreferences(
  viewer: AuthenticatedUser,
  patch: PreferencePatch,
): Promise<NotificationPreferencesView> {
  return updateOwnPreferences(viewer, patch);
}
