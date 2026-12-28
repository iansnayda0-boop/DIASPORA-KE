import {
  NOTIFICATION_CATEGORY_LABELS,
  type NotificationCategory,
} from './types/notification.types';

/** Only app-relative paths are accepted for navigation. */
export function isSafeAppPath(path: string | null | undefined): path is string {
  if (!path) return false;
  const trimmed = path.trim();
  return /^\/[A-Za-z0-9/_?=&.%-]*$/.test(trimmed) && !trimmed.startsWith('//');
}

/** "Just now", "5 min ago", "3 h ago", "2 days ago", then a short date. */
export function formatRelativeTime(value: string, now: Date = new Date()): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 0) return date.toLocaleDateString();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? 'Yesterday' : `${days} days ago`;
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function categoryLabel(category: NotificationCategory): string {
  return NOTIFICATION_CATEGORY_LABELS[category] ?? category;
}

export function buildNotificationQuery(params: {
  page?: number;
  limit?: number;
  unread?: boolean;
  category?: NotificationCategory;
}): string {
  const query = new URLSearchParams();
  query.set('page', String(params.page ?? 1));
  query.set('limit', String(params.limit ?? 20));
  if (params.unread) query.set('unread', 'true');
  if (params.category) query.set('category', params.category);
  return query.toString();
}
