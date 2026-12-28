interface Props {
  count: number;
}

/** Small unread counter for the bell. Caps the visible number at 99+. */
export default function NotificationBadge({ count }: Props) {
  if (count <= 0) return null;
  const label = count > 99 ? '99+' : String(count);
  return (
    <span className="notification-badge" aria-hidden="true">
      {label}
    </span>
  );
}
