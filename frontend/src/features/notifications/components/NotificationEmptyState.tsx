import { BellOff } from 'lucide-react';

interface Props {
  title?: string;
  description?: string;
}

export default function NotificationEmptyState({
  title = 'No notifications yet',
  description = 'When something important happens, you will see it here.',
}: Props) {
  return (
    <div className="notification-empty">
      <BellOff size={28} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}
