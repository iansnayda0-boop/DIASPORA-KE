import NotificationCard from './NotificationCard';
import NotificationEmptyState from './NotificationEmptyState';
import NotificationSkeleton from './NotificationSkeleton';
import type { NotificationItem } from '../types/notification.types';

interface Props {
  items: NotificationItem[];
  loading: boolean;
  busyIds?: Set<string>;
  onMarkRead: (id: string) => void | Promise<void>;
  onMarkUnread?: (id: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  emptyTitle?: string;
  emptyDescription?: string;
}

export default function NotificationList({
  items,
  loading,
  busyIds,
  onMarkRead,
  onMarkUnread,
  onDelete,
  emptyTitle,
  emptyDescription,
}: Props) {
  if (loading) return <NotificationSkeleton rows={4} />;
  if (items.length === 0) {
    return <NotificationEmptyState title={emptyTitle} description={emptyDescription} />;
  }
  return (
    <ul className="notification-list">
      {items.map((item) => (
        <li key={item.id}>
          <NotificationCard
            notification={item}
            busy={busyIds?.has(item.id) ?? false}
            onMarkRead={onMarkRead}
            onMarkUnread={onMarkUnread}
            onDelete={onDelete}
          />
        </li>
      ))}
    </ul>
  );
}
