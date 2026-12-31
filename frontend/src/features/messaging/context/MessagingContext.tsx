import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../../../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../../../services/supabase';
import * as messagingService from '../services/messagingService';
import type { ConversationSummary, MessagingPrivacyView } from '../types';

type MessageRow = {
  id?: unknown;
  conversation_id?: unknown;
  sender_id?: unknown;
  content?: unknown;
};

interface MessagingContextValue {
  conversations: ConversationSummary[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  setError: (message: string | null) => void;
  realtimeUnavailable: boolean;
  unreadTotal: number;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  applyConversation: (id: string, patch: Partial<ConversationSummary>) => void;
  newConversationOpen: boolean;
  openNewConversation: () => void;
  closeNewConversation: () => void;
  favouriteConversation: (id: string, favourite: boolean) => Promise<void>;
  archiveConversation: (id: string, archived: boolean) => Promise<void>;
  markConversationRead: (id: string) => Promise<void>;
}

const MessagingContext = createContext<MessagingContextValue | undefined>(undefined);

function byActivity(left: ConversationSummary, right: ConversationSummary): number {
  return (right.lastMessageAt ?? right.createdAt).localeCompare(
    left.lastMessageAt ?? left.createdAt,
  );
}

export function MessagingProvider({ children }: { children: ReactNode }) {
  const { user, emailVerified } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [realtimeUnavailable, setRealtimeUnavailable] = useState(false);
  const [realtimeAttempt, setRealtimeAttempt] = useState(0);
  const [newConversationOpen, setNewConversationOpen] = useState(false);

  const conversationsRef = useRef(conversations);
  const privacyRef = useRef<MessagingPrivacyView | null>(null);
  conversationsRef.current = conversations;

  const mergeConversations = useCallback((incoming: ConversationSummary[], keepExisting: boolean) => {
    setConversations((current) => {
      const byId = new Map(incoming.map((item) => [item.id, item]));
      if (keepExisting) {
        for (const item of current) {
          if (!byId.has(item.id)) byId.set(item.id, item);
        }
      }
      return [...byId.values()].sort(byActivity);
    });
  }, []);

  // Initial page load.
  useEffect(() => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    messagingService
      .listConversations(1, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setConversations(result.items);
        setPage(1);
        setHasMore(result.pagination.hasMore);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'The inbox could not load.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [user?.id]);

  // The signed-in member's privacy settings decide whether browser
  // notifications are shown for new messages.
  useEffect(() => {
    if (!user?.id || !emailVerified) return;
    let active = true;
    messagingService
      .getMessagingPrivacy()
      .then((result) => {
        if (active) privacyRef.current = result;
      })
      .catch(() => {
        // Keep defaults when settings cannot be loaded.
      });
    return () => {
      active = false;
    };
  }, [emailVerified, user?.id]);

  const refresh = useCallback(async () => {
    try {
      const result = await messagingService.listConversations(1);
      mergeConversations(result.items, true);
      setHasMore(
        result.pagination.hasMore || conversationsRef.current.length > result.items.length,
      );
    } catch (caught) {
      console.warn('[messaging] inbox refresh failed', {
        message: caught instanceof Error ? caught.message : 'unknown error',
      });
    }
  }, [mergeConversations]);

  // Any part of the messaging UI can ask the list to refresh.
  useEffect(() => {
    const handler = () => void refresh();
    window.addEventListener('diaspora:messages-updated', handler);
    return () => window.removeEventListener('diaspora:messages-updated', handler);
  }, [refresh]);

  // Inbox realtime: new messages, edits, and read receipts.
  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    let active = true;
    let refreshTimer = 0;

    const notifyBrowser = (row: MessageRow) => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      if (!document.hidden) return;
      if (privacyRef.current && !privacyRef.current.allowMessageNotifications) return;
      const conversationId = typeof row.conversation_id === 'string' ? row.conversation_id : null;
      if (!conversationId) return;
      const conversation = conversationsRef.current.find((item) => item.id === conversationId);
      const title = conversation
        ? `${conversation.participant.displayName} · Diaspora KE`
        : 'Diaspora KE';
      const content = typeof row.content === 'string' ? row.content.trim() : '';
      try {
        new Notification(title, {
          body: content ? content.slice(0, 120) : 'You received a new message.',
          tag: `diaspora-message-${conversationId}`,
        });
      } catch {
        // The browser may block the notification.
      }
    };

    const onMessage = (payload: { new?: MessageRow }) => {
      const row = payload.new ?? {};
      if (typeof row.sender_id === 'string' && row.sender_id !== user.id) {
        notifyBrowser(row);
      }
    };

    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
      }, 150);
    };

    const channel = supabase
      .channel(`messaging-inbox:${user.id}`, {
        config: { private: true, broadcast: { self: false }, presence: { key: user.id } },
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        onMessage(payload as { new?: MessageRow });
        scheduleRefresh();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, scheduleRefresh)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'message_reads' },
        scheduleRefresh,
      )
      .subscribe((status) => {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          setRealtimeUnavailable(false);
          setRealtimeAttempt(0);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeUnavailable(true);
        }
      });

    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [realtimeAttempt, user?.id]);

  // Retry realtime with backoff after a temporary failure.
  useEffect(() => {
    if (!realtimeUnavailable || !user?.id) return;
    const delay = Math.min(30000, 5000 * Math.max(1, realtimeAttempt + 1));
    const timer = window.setTimeout(() => setRealtimeAttempt((current) => current + 1), delay);
    return () => window.clearTimeout(timer);
  }, [realtimeAttempt, realtimeUnavailable, user?.id]);

  useEffect(() => {
    setRealtimeAttempt(0);
    setRealtimeUnavailable(false);
  }, [user?.id]);

  // Polling fallback when realtime is unavailable.
  useEffect(() => {
    if (!realtimeUnavailable || !user?.id) return;
    let active = true;
    let refreshing = false;
    const run = async () => {
      if (!active || refreshing) return;
      refreshing = true;
      try {
        await refresh();
      } finally {
        refreshing = false;
      }
    };
    void run();
    const interval = window.setInterval(() => void run(), 8000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [realtimeUnavailable, refresh, user?.id]);

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await messagingService.listConversations(page + 1);
      mergeConversations(result.items, true);
      setPage((current) => current + 1);
      setHasMore(result.pagination.hasMore);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'More conversations could not load.');
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, mergeConversations, page]);

  const applyConversation = useCallback((id: string, patch: Partial<ConversationSummary>) => {
    setConversations((current) =>
      current
        .map((item) => (item.id === id ? { ...item, ...patch } : item))
        .sort(byActivity),
    );
  }, []);

  const favouriteConversation = useCallback(
    async (id: string, favourite: boolean) => {
      const result = await messagingService.setConversationFavourite(id, favourite);
      applyConversation(id, { isFavourite: result.isFavourite });
    },
    [applyConversation],
  );

  const archiveConversation = useCallback(
    async (id: string, archived: boolean) => {
      const result = await messagingService.setConversationArchived(id, archived);
      applyConversation(id, { isArchived: result.isArchived });
    },
    [applyConversation],
  );

  const markConversationRead = useCallback(
    async (id: string) => {
      await messagingService.markRead(id);
      applyConversation(id, { unreadCount: 0 });
      window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
    },
    [applyConversation],
  );

  const unreadTotal = useMemo(
    () => conversations.reduce((sum, item) => sum + (item.unreadCount || 0), 0),
    [conversations],
  );

  const value = useMemo<MessagingContextValue>(
    () => ({
      conversations,
      loading,
      loadingMore,
      hasMore,
      error,
      setError,
      realtimeUnavailable,
      unreadTotal,
      refresh,
      loadMore,
      applyConversation,
      newConversationOpen,
      openNewConversation: () => setNewConversationOpen(true),
      closeNewConversation: () => setNewConversationOpen(false),
      favouriteConversation,
      archiveConversation,
      markConversationRead,
    }),
    [
      archiveConversation,
      applyConversation,
      conversations,
      error,
      favouriteConversation,
      hasMore,
      loadMore,
      loading,
      loadingMore,
      markConversationRead,
      newConversationOpen,
      realtimeUnavailable,
      refresh,
      unreadTotal,
    ],
  );

  return <MessagingContext.Provider value={value}>{children}</MessagingContext.Provider>;
}

export function useMessaging(): MessagingContextValue {
  const context = useContext(MessagingContext);
  if (!context) throw new Error('useMessaging must be used inside MessagingProvider');
  return context;
}
