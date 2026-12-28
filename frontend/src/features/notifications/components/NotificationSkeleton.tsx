interface Props {
  rows?: number;
}

export default function NotificationSkeleton({ rows = 3 }: Props) {
  return (
    <div className="notification-skeleton-list" aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="notification-skeleton-row">
          <span className="notification-skeleton-line notification-skeleton-line-sm" />
          <span className="notification-skeleton-line" />
          <span className="notification-skeleton-line notification-skeleton-line-md" />
        </div>
      ))}
      <span className="sr-only" role="status">
        Loading notifications…
      </span>
    </div>
  );
}
