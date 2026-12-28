import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, Settings } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import * as notificationService from '../services/notificationService';
import { announceNotificationsChanged } from '../hooks/useUnreadNotifications';
import NotificationCard from './NotificationCard';
import NotificationEmptyState from './NotificationEmptyState';
import NotificationSkeleton from './NotificationSkeleton';
import type { NotificationItem } from '../types/notification.types';

interface Props {
  onClose: () => void;
}

const RECENT_LIMIT = 8;

export default function NotificationDropdown({ onClose }: Props) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const page = await notificationService.listNotifications({ page: 1, limit: RECENT_LIMIT }, signal);
      if (signal?.aborted) return;
      setItems(page.items);
    } catch (caught) {
      if (signal?.aborted) return;
      setError(caught instanceof Error ? caught.message : 'Notifications could not be loaded.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const withBusy = async (id: string, work: () => Promise<void>) => {
    setBusyIds((current) => new Set(current).add(id));
    setError(null);
    try {
      await work();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The notification could not be updated.');
    } finally {
      setBusyIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const markRead = (id: string) =>
    withBusy(id, async () => {
      await notificationService.markNotificationRead(id);
      setItems((current) => current.map((item) => (item.id === id ? { ...item, isRead: true } : item)));
      announceNotificationsChanged();
    });

  const remove = (id: string) =>
    withBusy(id, async () => {
      await notificationService.deleteNotification(id);
      setItems((current) => current.filter((item) => item.id !== id));
      announceNotificationsChanged();
    });

  const markAll = async () => {
    setError(null);
    try {
      await notificationService.markAllNotificationsRead();
      setItems((current) => current.map((item) => ({ ...item, isRead: true })));
      announceNotificationsChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Notifications could not be marked as read.');
    }
  };

  const hasUnread = items.some((item) => !item.isRead);

  return (
    <div className="notification-dropdown" role="dialog" aria-label="Notifications">
      <div className="notification-dropdown-head">
        <h2>Notifications</h2>
        <div className="notification-dropdown-actions">
          <button
            type="button"
            className="notification-icon-button"
            onClick={() => void markAll()}
            disabled={!hasUnread || loading}
            aria-label="Mark all notifications as read"
            title="Mark all as read"
          >
            <CheckCheck size={17} aria-hidden="true" />
          </button>
          <Link
            to="/settings/notifications"
            className="notification-icon-button"
            onClick={onClose}
            aria-label="Notification settings"
            title="Notification settings"
          >
            <Settings size={17} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="notification-dropdown-body">
        {error ? (
          <div className="notification-dropdown-message">
            <Alert variant="error">
              <p>{error}</p>
            </Alert>
            <button type="button" className="btn btn-secondary" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : loading ? (
          <NotificationSkeleton rows={3} />
        ) : items.length === 0 ? (
          <NotificationEmptyState
            title="You are all caught up"
            description="New activity will appear here."
          />
        ) : (
          <ul className="notification-list notification-list-compact">
            {items.map((item) => (
              <li key={item.id}>
                <NotificationCard
                  notification={item}
                  compact
                  busy={busyIds.has(item.id)}
                  onMarkRead={markRead}
                  onDelete={remove}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="notification-dropdown-foot">
        <Link to="/notifications" className="notification-view-all" onClick={onClose}>
          View all notifications
        </Link>
      </div>
    </div>
  );
}
