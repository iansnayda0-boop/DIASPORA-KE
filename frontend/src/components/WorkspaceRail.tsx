import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  CircleDot,
  Compass,
  LayoutDashboard,
  MessageSquare,
  Settings,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ProfileAvatar from '../features/profiles/components/ProfileAvatar';
import { getUnreadMessageCount } from '../features/messaging/services/messagingService';
import { getStatusUnreadCount } from '../features/status/services/statusService';

interface RailItem {
  to: string;
  label: string;
  icon: typeof MessageSquare;
  badge?: number;
  active?: boolean;
}

interface Props {
  chatUnread?: number;
}

/** Shared narrow navigation rail for the Messages and Status workspaces. */
export default function WorkspaceRail({ chatUnread }: Props) {
  const { profile, me, emailVerified } = useAuth();
  const { pathname } = useLocation();
  const [statusUnseen, setStatusUnseen] = useState(0);
  const [localChatUnread, setLocalChatUnread] = useState(0);
  const displayName = profile?.fullName ?? me?.profile.fullName ?? 'Member';
  const avatarUrl = profile?.avatarUrl ?? null;

  useEffect(() => {
    if (!emailVerified) {
      setStatusUnseen(0);
      setLocalChatUnread(0);
      return;
    }
    const controller = new AbortController();
    const refreshStatuses = () => {
      getStatusUnreadCount(controller.signal)
        .then(({ count }) => setStatusUnseen(count))
        .catch(() => {
          // The page shows its own error state. The rail stays quiet.
        });
    };
    const refreshChats = () => {
      getUnreadMessageCount(controller.signal)
        .then(({ count }) => setLocalChatUnread(count))
        .catch(() => {
          // The Chats page shows its own error state.
        });
    };
    refreshStatuses();
    if (chatUnread === undefined) refreshChats();
    const interval = window.setInterval(() => {
      refreshStatuses();
      if (chatUnread === undefined) refreshChats();
    }, 45_000);
    window.addEventListener('diaspora:status-updated', refreshStatuses);
    window.addEventListener('diaspora:messages-updated', refreshChats);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener('diaspora:status-updated', refreshStatuses);
      window.removeEventListener('diaspora:messages-updated', refreshChats);
    };
  }, [chatUnread, emailVerified]);

  const onChats =
    pathname === '/messages' ||
    (pathname.startsWith('/messages/') && pathname !== '/messages/discover');
  const onStatus = pathname === '/status' || pathname.startsWith('/status/');
  const onDiscover = pathname === '/messages/discover';
  const onCommunities = pathname === '/communities' || pathname.startsWith('/communities/');
  const onNotifications = pathname === '/notifications';
  const onMessagingSettings = pathname === '/settings/messaging';

  const items: RailItem[] = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/messages', label: 'Chats', icon: MessageSquare, badge: chatUnread ?? localChatUnread, active: onChats },
    { to: '/status', label: 'Status', icon: CircleDot, badge: statusUnseen, active: onStatus },
    { to: '/messages/discover', label: 'Find members', icon: Compass, active: onDiscover },
    { to: '/communities', label: 'Communities', icon: UsersRound, active: onCommunities },
    { to: '/notifications', label: 'Notifications', icon: Bell, active: onNotifications },
    { to: '/settings/messaging', label: 'Messaging settings', icon: Settings, active: onMessagingSettings },
  ];

  return (
    <nav className="msg-rail" aria-label="Workspace navigation">
      <div className="msg-rail-top">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`msg-rail-link${item.active ? ' is-active' : ''}`}
              aria-label={item.badge ? `${item.label}, ${item.badge} unread` : item.label}
              aria-current={item.active ? 'page' : undefined}
              data-tooltip={item.label}
            >
              <Icon size={21} aria-hidden="true" />
              {item.badge !== undefined && item.badge > 0 ? (
                <span className="msg-rail-badge" aria-hidden="true">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
      <div className="msg-rail-bottom">
        <Link
          to="/profile"
          className="msg-rail-profile"
          aria-label={`View profile: ${displayName}`}
          data-tooltip="My profile"
        >
          <ProfileAvatar url={avatarUrl} name={displayName} size="sm" />
        </Link>
      </div>
    </nav>
  );
}
