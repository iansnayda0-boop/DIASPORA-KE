import type { ReactNode } from 'react';
import { Users } from 'lucide-react';
import '../../../styles/discovery.css';

interface Props {
  title: string;
  message: string;
  action?: ReactNode;
}

export default function DiscoveryEmptyState({ title, message, action }: Props) {
  return (
    <div className="empty-state-card card">
      <span className="empty-state-icon" aria-hidden="true">
        <Users size={22} />
      </span>
      <h2>{title}</h2>
      <p>{message}</p>
      {action}
    </div>
  );
}
