import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, Settings, Trash2 } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import NotificationFilters from '../components/NotificationFilters';
import NotificationList from '../components/NotificationList';
import { useNotifications } from '../hooks/useNotifications';
import type { NotificationCategory } from '../types/notification.types';
import '../styles/notifications.css';

const PAGE_LIMIT = 20;

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<NotificationCategory | 'ALL'>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  const { items, pagination, loading, error, reload, markRead, markUnread, markAllRead, clearAll, remove } =
    useNotifications({
      page,
      category: category === 'ALL' ? undefined : category,
      unreadOnly,
      limit: PAGE_LIMIT,
    });

  const changeCategory = (next: NotificationCategory | 'ALL') => {
    setCategory(next);
    setPage(1);
  };

  const changeUnread = (next: boolean) => {
    setUnreadOnly(next);
    setPage(1);
  };

  const withBusy = async (id: string, work: () => Promise<void>) => {
    setBusyIds((current) => new Set(current).add(id));
    setActionError(null);
    try {
      await work();
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'The notification could not be updated.');
    } finally {
      setBusyIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Clear all notifications? This cannot be undone.')) return;
    setActionError(null);
    try {
      await clearAll();
      setPage(1);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Notifications could not be cleared.');
    }
  };

  const handleMarkAll = async () => {
    setActionError(null);
    try {
      await markAllRead();
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Notifications could not be marked as read.');
    }
  };

  const errorMessage = error ?? actionError;
  const totalPages = pagination?.totalPages ?? 0;

  return (
    <section className="notifications-page">
      <header className="page-heading">
        <div>
          <h1>Notifications</h1>
          <p>Updates from your connections, communities, events and account.</p>
        </div>
        <div className="notification-page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={() => void handleMarkAll()}
          >
            <CheckCheck size={16} aria-hidden="true" />
            Mark all as read
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading || items.length === 0}
            onClick={() => void handleClearAll()}
          >
            <Trash2 size={16} aria-hidden="true" />
            Clear all
          </button>
          <Link to="/settings/notifications" className="btn btn-secondary">
            <Settings size={16} aria-hidden="true" />
            Settings
          </Link>
        </div>
      </header>

      <NotificationFilters
        category={category}
        unreadOnly={unreadOnly}
        onCategoryChange={changeCategory}
        onUnreadChange={changeUnread}
      />

      {errorMessage ? (
        <div className="notification-page-message">
          <Alert variant="error">
            <p>{errorMessage}</p>
          </Alert>
          {error ? (
            <button type="button" className="btn btn-secondary" onClick={() => void reload()}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      <NotificationList
        items={items}
        loading={loading}
        busyIds={busyIds}
        onMarkRead={(id) => withBusy(id, () => markRead(id))}
        onMarkUnread={(id) => withBusy(id, () => markUnread(id))}
        onDelete={(id) => withBusy(id, () => remove(id))}
        emptyTitle={unreadOnly ? 'Nothing unread' : 'No notifications yet'}
        emptyDescription={
          unreadOnly
            ? 'You have read every notification in this list.'
            : 'When something important happens, you will see it here.'
        }
      />

      {pagination && totalPages > 1 ? (
        <nav className="notification-pagination" aria-label="Notification pages">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={page <= 1 || loading}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Previous
          </button>
          <span aria-live="polite">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!pagination.hasMore || loading}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </nav>
      ) : null}
    </section>
  );
}
