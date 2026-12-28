import { useCallback, useEffect, useState } from 'react';
import * as notificationService from '../services/notificationService';

export const NOTIFICATIONS_CHANGED_EVENT = 'diaspora:notifications-changed';

/** Tells the bell and every open list to refresh after a notification action. */
export function announceNotificationsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
  }
}

/**
 * Unread count for the bell. Refreshes on an interval and whenever a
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
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChange);
    };
  }, [pollMs]);

  return { count, loading, error, refresh };
}
