import { apiRequest } from '../../../services/api';
import { buildNotificationQuery } from '../notificationUtils';
import type {
  NotificationItem,
  NotificationListParams,
  NotificationPage,
  NotificationPreferences,
  UnreadCounts,
} from '../types/notification.types';

export function listNotifications(
  params: NotificationListParams = {},
  signal?: AbortSignal,
): Promise<NotificationPage> {
  return apiRequest<NotificationPage>(`/notifications?${buildNotificationQuery(params)}`, {
    auth: true,
    signal,
  });
}

export function getUnreadCount(
  signal?: AbortSignal,
): Promise<{ unreadCount: number }> {
  return apiRequest<{ unreadCount: number }>('/notifications/unread-count', {
    auth: true,
    signal,
  });
}

export function getUnreadCounts(signal?: AbortSignal): Promise<UnreadCounts> {
  return apiRequest<UnreadCounts>('/notifications/unread-counts', {
    auth: true,
    signal,
  });
}

export function getNotification(id: string, signal?: AbortSignal): Promise<NotificationItem> {
  return apiRequest<NotificationItem>(`/notifications/${encodeURIComponent(id)}`, {
    auth: true,
    signal,
  });
}

export function markNotificationRead(id: string): Promise<NotificationItem> {
  return apiRequest<NotificationItem>(`/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
    auth: true,
  });
}

export function markNotificationUnread(id: string): Promise<NotificationItem> {
  return apiRequest<NotificationItem>(`/notifications/${encodeURIComponent(id)}/unread`, {
    method: 'PATCH',
    auth: true,
  });
}

export function markAllNotificationsRead(): Promise<{ updated: number; unreadCount: number }> {
  return apiRequest<{ updated: number; unreadCount: number }>('/notifications/read-all', {
    method: 'PATCH',
    auth: true,
  });
}

export function clearAllNotifications(): Promise<{ cleared: number; unreadCount: number }> {
  return apiRequest<{ cleared: number; unreadCount: number }>('/notifications/clear', {
    method: 'DELETE',
    auth: true,
  });
}

export function deleteNotification(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/notifications/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

export function getNotificationPreferences(signal?: AbortSignal): Promise<NotificationPreferences> {
  return apiRequest<NotificationPreferences>('/notification-preferences', {
    auth: true,
    signal,
  });
}

export function updateNotificationPreferences(
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  return apiRequest<NotificationPreferences>('/notification-preferences', {
    method: 'PATCH',
    body: patch,
    auth: true,
  });
}
