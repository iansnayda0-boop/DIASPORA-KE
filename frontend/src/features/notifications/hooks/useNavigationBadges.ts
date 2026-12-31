import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useAuth } from '../../../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../../../services/supabase';
import { getUnreadMessageCount } from '../../messaging/services/messagingService';
import { getStatusUnreadCount } from '../../status/services/statusService';
import * as notificationService from '../services/notificationService';
import {
  NOTIFICATIONS_CHANGED_EVENT,
  subscribeToNotifications,
} from './useUnreadNotifications';

/**
 * Maps each supported notification type to the navigation destination that
 * owns it. Every unread notification counts on exactly one tab.
 *
 * MESSAGE_RECEIVED and STATUS_REPLY are routed to /messages but their badge
 * uses the real unread-message count, so their notification rows are not added
 * again (this avoids duplicate counting).
 */
export const NOTIFICATION_ROUTE_BY_TYPE: Record<string, string> = {
  CONNECTION_REQUEST: '/connections',
  CONNECTION_ACCEPTED: '/connections',

  COMMUNITY_JOIN_REQUEST: '/communities/me',
  COMMUNITY_REQUEST_APPROVED: '/communities/me',
  COMMUNITY_REQUEST_REJECTED: '/communities/me',
  COMMUNITY_MEMBER_REMOVED: '/communities/me',
  COMMUNITY_UPDATE: '/communities/me',
  COMMUNITY_OWNERSHIP: '/communities/me',

  EVENT_CREATED: '/events',
  EVENT_UPDATED: '/events',
  EVENT_CANCELLED: '/events',
  EVENT_ANNOUNCEMENT: '/events',

  EVENT_RSVP_CONFIRMED: '/events/me',
  EVENT_RSVP_CANCELLED: '/events/me',
  EVENT_REGISTRATION_PENDING: '/events/me',
  EVENT_REGISTRATION_WAITLISTED: '/events/me',
  EVENT_REGISTRATION_APPROVED: '/events/me',
  EVENT_REGISTRATION_REJECTED: '/events/me',
  EVENT_WAITLIST_PROMOTED: '/events/me',
  EVENT_REMINDER: '/events/me',

  STATUS_REACTION: '/status',
  REPORT_STATUS_CHANGED: '/reports',

  MODERATION_WARNING: '/notifications',
  MODERATION_RESTRICTION: '/notifications',
  MODERATION_SUSPENSION: '/notifications',
  MODERATION_CONTENT_REMOVED: '/notifications',
  ACCOUNT_SUSPENDED: '/notifications',
  ACCOUNT_RESTORED: '/notifications',
  SYSTEM_ANNOUNCEMENT: '/notifications',
};

/** Routes whose badge is supplied by the domain unread count, not by rows. */
const DOMAIN_COUNTED_ROUTES = new Set(['/messages', '/status']);

export function mapNotificationCountsToRoutes(
  byType: Record<string, number>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [type, count] of Object.entries(byType)) {
    if (!count) continue;
    const route = NOTIFICATION_ROUTE_BY_TYPE[type];
    if (!route || DOMAIN_COUNTED_ROUTES.has(route)) continue;
    counts[route] = (counts[route] ?? 0) + count;
  }
  return counts;
}

/**
 * Central unread-count hook for the navigation drawer badges.
 *
 * - Messages: real unread messages from /conversations/unread-count.
 * - Status: unseen status updates plus unread status-reaction notifications.
 * - Other tabs: unread notifications mapped from the existing notifications
 *   table by type, read through the signed-in user's RLS-scoped client.
 *
 * Counts refresh on Supabase Realtime events, local app events, window focus,
 * and a low-frequency polling fallback. One hook instance is mounted in the
 * navigation drawer, so subscriptions are not duplicated.
 */
export function useNavigationBadges(pollMs = 60_000) {
  const { user, emailVerified } = useAuth();
  const [byType, setByType] = useState<Record<string, number>>({});
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadStatuses, setUnreadStatuses] = useState(0);
  const sequenceRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!emailVerified || !user?.id) return;
    const sequence = ++sequenceRef.current;

    const [notifications, messages, statuses] = await Promise.allSettled([
      notificationService.getUnreadCounts(),
      getUnreadMessageCount(),
      getStatusUnreadCount(),
    ]);
    if (sequence !== sequenceRef.current) return;

    if (notifications.status === 'fulfilled') {
      setByType(notifications.value.byType ?? {});
    } else {
      console.error('[notifications] unread counts could not be refreshed', notifications.reason);
    }
    if (messages.status === 'fulfilled') {
      setUnreadMessages(messages.value.count);
    } else {
      console.error('[messaging] unread count could not be refreshed', messages.reason);
    }
    if (statuses.status === 'fulfilled') {
      setUnreadStatuses(statuses.value.count);
    } else {
      console.error('[status] unread count could not be refreshed', statuses.reason);
    }
  }, [emailVerified, user?.id]);

  useEffect(() => {
    if (!emailVerified || !user?.id) {
      sequenceRef.current += 1;
      setByType({});
      setUnreadMessages(0);
      setUnreadStatuses(0);
      return;
    }

    const onActivity = () => void refresh();
    void refresh();

    const timer = window.setInterval(() => void refresh(), pollMs);
    window.addEventListener('diaspora:messages-updated', onActivity);
    window.addEventListener('diaspora:status-updated', onActivity);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onActivity);
    window.addEventListener('focus', onActivity);

    const unsubscribeNotifications = subscribeToNotifications(user.id, onActivity);

    let messagesChannel: RealtimeChannel | null = null;
    if (isSupabaseConfigured) {
      messagesChannel = supabase
        .channel(`navigation-badges:${user.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'messages',
            filter: `sender_id=neq.${user.id}`,
          },
          onActivity,
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'message_reads',
            filter: `user_id=eq.${user.id}`,
          },
          onActivity,
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'conversation_members',
            filter: `user_id=eq.${user.id}`,
          },
          onActivity,
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') onActivity();
        });
    }

    return () => {
      sequenceRef.current += 1;
      window.clearInterval(timer);
      window.removeEventListener('diaspora:messages-updated', onActivity);
      window.removeEventListener('diaspora:status-updated', onActivity);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onActivity);
      window.removeEventListener('focus', onActivity);
      unsubscribeNotifications();
      if (messagesChannel) void supabase.removeChannel(messagesChannel);
    };
  }, [emailVerified, user?.id, pollMs, refresh]);

  const counts = useMemo(() => {
    const next = mapNotificationCountsToRoutes(byType);
    next['/messages'] = unreadMessages;
    next['/status'] = unreadStatuses + (byType.STATUS_REACTION ?? 0);
    return next;
  }, [byType, unreadMessages, unreadStatuses]);

  return { counts };
}
