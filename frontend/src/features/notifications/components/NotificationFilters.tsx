import { NOTIFICATION_CATEGORIES, NOTIFICATION_CATEGORY_LABELS } from '../types/notification.types';
import type { NotificationCategory } from '../types/notification.types';

interface Props {
  category: NotificationCategory | 'ALL';
  unreadOnly: boolean;
  onCategoryChange: (category: NotificationCategory | 'ALL') => void;
  onUnreadChange: (unreadOnly: boolean) => void;
}

export default function NotificationFilters({ category, unreadOnly, onCategoryChange, onUnreadChange }: Props) {
  return (
    <div className="notification-filters" role="search" aria-label="Filter notifications">
      <label className="notification-filter-field" htmlFor="notification-category">
        <span className="field-label">Category</span>
        <select
          id="notification-category"
          className="select"
          value={category}
          onChange={(event) => onCategoryChange(event.target.value as NotificationCategory | 'ALL')}
        >
          <option value="ALL">All categories</option>
          {NOTIFICATION_CATEGORIES.map((item) => (
            <option key={item} value={item}>
              {NOTIFICATION_CATEGORY_LABELS[item]}
            </option>
          ))}
        </select>
      </label>

      <label className="checkbox-row notification-unread-toggle" htmlFor="notification-unread-only">
        <input
          id="notification-unread-only"
          type="checkbox"
          checked={unreadOnly}
          onChange={(event) => onUnreadChange(event.target.checked)}
        />
        <span>Unread only</span>
      </label>
    </div>
  );
}
