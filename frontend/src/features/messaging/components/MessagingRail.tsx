import WorkspaceRail from '../../../components/WorkspaceRail';
import { useMessaging } from '../context/MessagingContext';

export default function MessagingRail() {
  const { unreadTotal } = useMessaging();
  return <WorkspaceRail chatUnread={unreadTotal} />;
}
