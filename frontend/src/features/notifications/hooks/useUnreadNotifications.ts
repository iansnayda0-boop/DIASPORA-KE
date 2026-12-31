import { useCallback, useEffect, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../../../services/supabase';
import * as notificationService from '../services/notificationService';

export const NOTIFICATIONS_CHANGED_EVENT = 'diaspora:notifications-changed';

/** Tells the bell and every open list to refresh after a notification action. */
export function announceNotificationsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
  }
}

interface SharedRealtime {
  channel: RealtimeChannel;
  listeners: Set<() => void>;
}

// One channel per signed-in member, shared by every mounted hook. This avoids
// duplicate subscriptions when the bell and a page are both open.
const realtimeByUser = new Map<string, SharedRealtime>();

function unsubscribeFromNotifications(userId: string, listener: () => void): void {
  const shared = realtimeByUser.get(userId);
  if (!shared) return;
  shared.listeners.delete(listener);
  if (shared.listeners.size === 0) {
    realtimeByUser.delete(userId);
    void supabase.removeChannel(shared.channel);
  }
}

export function subscribeToNotifications(userId: string, listener: () => void): () => void {
  if (!isSupabaseConfigured) return () => undefined;

  let shared = realtimeByUser.get(userId);
  if (!shared) {
    const listeners = new Set<() => void>();
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          for (const notify of listeners) notify();
        },
      )
      .subscribe((status) => {
        // After a reconnection, refresh once so nothing that happened while
        // offline is missed.
        if (status === 'SUBSCRIBED') {
          for (const notify of listeners) notify();
        }
      });
    shared = { channel, listeners };
    realtimeByUser.set(userId, shared);
  }
  shared.listeners.add(listener);

  return () => unsubscribeFromNotifications(userId, listener);
}

/**
 * Unread count for the bell. Refreshes when a Supabase Realtime notification
 * arrives for this user, on an interval as a fallback, and whenever a
 * notification action fires NOTIFICATIONS_CHANGED_EVENT.
 */
export function useUnreadNotifications(pollMs = 60_000) {
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await notificationService.getUnreadCount();
      setCount(result.unreadCount);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unread count could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribeRealtime: (() => void) | null = null;

    const load = async () => {
      try {
        const result = await notificationService.getUnreadCount();
        if (!active) return;
        setCount(result.unreadCount);
        setError(null);
      } catch (caught) {
        if (!active) return;
        setError(caught instanceof Error ? caught.message : 'Unread count could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), pollMs);
    const onChange = () => void load();
    const onFocus = () => void load();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
    window.addEventListener('focus', onFocus);

    if (isSupabaseConfigured) {
      void supabase.auth
        .getUser()
        .then(({ data }) => {
          if (!active || !data.user) return;
          unsubscribeRealtime = subscribeToNotifications(data.user.id, onChange);
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
      window.removeEventListener('focus', onFocus);
      unsubscribeRealtime?.();
    };
  }, [pollMs]);

  return { count, loading, error, refresh };
}
