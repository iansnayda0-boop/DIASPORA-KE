import { useCallback, useEffect, useState } from 'react';
import * as notificationService from '../services/notificationService';
import { announceNotificationsChanged } from './useUnreadNotifications';
import type {
  NotificationCategory,
  NotificationItem,
  NotificationPage,
} from '../types/notification.types';

interface UseNotificationsOptions {
  page: number;
  category?: NotificationCategory;
  unreadOnly?: boolean;
  limit?: number;
}

export function useNotifications({
  page,
  category,
  unreadOnly = false,
  limit = 20,
}: UseNotificationsOptions) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [pagination, setPagination] = useState<NotificationPage['pagination'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const result = await notificationService.listNotifications(
          { page, limit, category, unread: unreadOnly || undefined },
          signal,
        );
        if (signal?.aborted) return;
        setItems(result.items);
        setPagination(result.pagination);
      } catch (caught) {
        if (signal?.aborted) return;
        setError(caught instanceof Error ? caught.message : 'Your notifications could not be loaded.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [page, limit, category, unreadOnly],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const markRead = useCallback(async (id: string) => {
    const updated = await notificationService.markNotificationRead(id);
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, isRead: true, readAt: updated.readAt } : item)),
    );
    announceNotificationsChanged();
  }, []);

  const markUnread = useCallback(async (id: string) => {
    const updated = await notificationService.markNotificationUnread(id);
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, isRead: false, readAt: updated.readAt } : item,
      ),
    );
    announceNotificationsChanged();
  }, []);

  const markAllRead = useCallback(async () => {
    await notificationService.markAllNotificationsRead();
    setItems((current) => current.map((item) => ({ ...item, isRead: true })));
    announceNotificationsChanged();
  }, []);

  const clearAll = useCallback(async () => {
    await notificationService.clearAllNotifications();
    setItems([]);
    setPagination((current) =>
      current ? { ...current, total: 0, totalPages: 0, hasMore: false } : current,
    );
    announceNotificationsChanged();
  }, []);

  const remove = useCallback(
    async (id: string) => {
      await notificationService.deleteNotification(id);
      setItems((current) => current.filter((item) => item.id !== id));
      setPagination((current) =>
        current
          ? { ...current, total: Math.max(0, current.total - 1), totalPages: Math.max(0, Math.ceil(Math.max(0, current.total - 1) / current.limit)) }
          : current,
      );
      announceNotificationsChanged();
    },
    [],
  );

  return { items, pagination, loading, error, reload: load, markRead, markUnread, markAllRead, clearAll, remove };
}
