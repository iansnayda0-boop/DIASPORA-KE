import { Link } from 'react-router-dom';
import { Check, Mail, Trash2 } from 'lucide-react';
import { categoryLabel, formatRelativeTime, isSafeAppPath } from '../notificationUtils';
import type { NotificationItem } from '../types/notification.types';

interface Props {
  notification: NotificationItem;
  compact?: boolean;
  busy?: boolean;
  onMarkRead: (id: string) => void | Promise<void>;
  onMarkUnread?: (id: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
}

export default function NotificationCard({ notification, compact = false, busy = false, onMarkRead, onMarkUnread, onDelete }: Props) {
  const link = isSafeAppPath(notification.linkPath) ? notification.linkPath : null;

  const content = (
    <>
      <span className="notification-card-top">
        <span className={`notification-chip notification-chip-${notification.category.toLowerCase()}`}>
          {categoryLabel(notification.category)}
        </span>
        {!notification.isRead ? <span className="notification-unread-dot" aria-label="Unread" /> : null}
      </span>
      <span className="notification-card-title">{notification.title}</span>
      <span className="notification-card-body">{notification.body}</span>
      <span className="notification-card-time">{formatRelativeTime(notification.createdAt)}</span>
    </>
  );

  return (
    <article
      className={`notification-card${notification.isRead ? '' : ' is-unread'}${compact ? ' is-compact' : ''}`}
    >
      {link ? (
        <Link
          to={link}
          className="notification-card-link"
          onClick={() => {
            if (!notification.isRead) void onMarkRead(notification.id);
          }}
        >
          {content}
        </Link>
      ) : (
        <div className="notification-card-link">{content}</div>
      )}

      <div className="notification-card-actions">
        {!notification.isRead ? (
          <button
            type="button"
            className="notification-icon-button"
            aria-label={`Mark "${notification.title}" as read`}
            title="Mark as read"
            disabled={busy}
            onClick={() => void onMarkRead(notification.id)}
          >
            <Check size={16} aria-hidden="true" />
          </button>
        ) : onMarkUnread ? (
          <button
            type="button"
            className="notification-icon-button"
            aria-label={`Mark "${notification.title}" as unread`}
            title="Mark as unread"
            disabled={busy}
            onClick={() => void onMarkUnread(notification.id)}
          >
            <Mail size={16} aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          className="notification-icon-button"
          aria-label={`Delete "${notification.title}"`}
          title="Delete notification"
          disabled={busy}
          onClick={() => void onDelete(notification.id)}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
