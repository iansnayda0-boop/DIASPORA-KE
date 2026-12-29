import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MessageSquare, Search } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { useAuth } from '../../../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../../../services/supabase';
import { formatDate } from '../../../utils/formatDate';
import * as messagingService from '../services/messagingService';
import type { ConversationSummary } from '../types';
import '../../../styles/phase6.css';

export default function Inbox() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [startingConversation, setStartingConversation] = useState(false);
  const [realtimeUnavailable, setRealtimeUnavailable] = useState(false);
  const startAttempt = useRef<string | null>(null);
  const conversationsRef = useRef(conversations);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const recipientId = searchParams.get('recipient');

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const loadPage = useCallback(async (requestedPage: number, append: boolean, signal?: AbortSignal) => {
    const result = await messagingService.listConversations(requestedPage, signal);
    setConversations((current) => {
      if (!append) return result.items;
      const byId = new Map(current.map((item) => [item.id, item]));
      for (const item of result.items) byId.set(item.id, item);
      return [...byId.values()];
    });
    setPage(requestedPage);
    setHasMore(result.pagination.hasMore);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadPage(1, false, controller.signal)
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'The inbox could not load.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loadPage]);

  useEffect(() => {
      if (!recipientId || startAttempt.current === recipientId) return;
      startAttempt.current = recipientId;
      let active = true;
      setStartingConversation(true);
      messagingService
        .startConversation(recipientId)
        .then((conversation) => {
          if (active) navigate(`/messages/${conversation.id}`, { replace: true });
        })
        .catch((caught: unknown) => {
          if (active) {
            setError(caught instanceof Error ? caught.message : 'The conversation could not be started.');
            navigate('/messages', { replace: true });
          }
        })
        .finally(() => {
          if (active) setStartingConversation(false);
        });
      return () => {
        active = false;
      };
  }, [navigate, recipientId]);

  useEffect(() => {
      if (!isSupabaseConfigured || !user?.id) return;
      let refreshTimer = 0;
      const channel = supabase
        .channel(`messaging-inbox:${user.id}`, {
          config: {
            private: true,
            broadcast: { self: false },
            presence: { key: user.id },
          },
        })
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
        }, () => {
          window.clearTimeout(refreshTimer);
          refreshTimer = window.setTimeout(() => {
            messagingService
              .listConversations(1)
              .then((result) => {
                setConversations((current) => {
                  const byId = new Map(result.items.map((item) => [item.id, item]));
                  for (const item of current) {
                    if (!byId.has(item.id)) byId.set(item.id, item);
                  }
                  return [...byId.values()].sort((left, right) =>
                    (right.lastMessageAt ?? right.createdAt).localeCompare(
                      left.lastMessageAt ?? left.createdAt,
                    ),
                  );
                });
                setHasMore(
                  result.pagination.hasMore ||
                    conversationsRef.current.length > result.items.length,
                );
                window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
              })
              .catch((caught: unknown) => {
                setError(caught instanceof Error ? caught.message : 'The inbox could not refresh.');
              });
          }, 150);
        })
        .subscribe((status, subscriptionError) => {
          if (status === 'SUBSCRIBED') {
            setRealtimeUnavailable(false);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            setRealtimeUnavailable(true);
            console.error('[messaging] inbox realtime subscription failed', {
              status,
              message: subscriptionError?.message,
            });
          }
        });

      return () => {
        window.clearTimeout(refreshTimer);
        void supabase.removeChannel(channel);
      };
  }, [user?.id]);

  useEffect(() => {
    if (!realtimeUnavailable || !user?.id) return;

    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (!active || refreshing) return;
      refreshing = true;
      try {
        const result = await messagingService.listConversations(1);
        if (!active) return;
        setConversations((current) => {
          const byId = new Map(result.items.map((item) => [item.id, item]));
          for (const item of current) {
            if (!byId.has(item.id)) byId.set(item.id, item);
          }
          return [...byId.values()].sort((left, right) =>
            (right.lastMessageAt ?? right.createdAt).localeCompare(
              left.lastMessageAt ?? left.createdAt,
            ),
          );
        });
        setHasMore(result.pagination.hasMore || conversationsRef.current.length > result.items.length);
      } catch (caught) {
        console.warn('[messaging] inbox fallback refresh failed', {
          message: caught instanceof Error ? caught.message : 'unknown error',
        });
      } finally {
        refreshing = false;
      }
    };

    void refresh();
    const interval = window.setInterval(() => void refresh(), 8000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [realtimeUnavailable, user?.id]);

  async function loadMore() {
      setLoadingMore(true);
      setError(null);
      try {
        await loadPage(page + 1, true);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'More conversations could not load.');
      } finally {
        setLoadingMore(false);
      }
  }

  const shown = useMemo(() => {
    const needle = term.trim().toLowerCase();
    if (!needle) return conversations;
    return conversations.filter((conversation) =>
      conversation.participant.displayName.toLowerCase().includes(needle),
    );
  }, [conversations, term]);

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Messages</h1>
          <p>Private conversations with your connections.</p>
        </div>
      </header>

      {error && <Alert variant="error">{error}</Alert>}
      {realtimeUnavailable && (
        <Alert variant="info">Live updates are unavailable. The inbox will refresh every few seconds.</Alert>
      )}
      {startingConversation && <p role="status">Starting conversation…</p>}

      <div className="phase6-toolbar">
        <label className="phase6-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search conversations</span>
          <input
            type="search"
            placeholder="Search by name"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
          />
        </label>
      </div>

      {loading ? (
        <div className="skeleton-grid" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="skeleton-card" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="empty-state">
          <MessageSquare size={28} aria-hidden="true" />
          <h2>No conversations yet</h2>
          <p>Open a member profile and choose “Send a message” to start, or discover verified members.</p>
          <Link className="btn btn-primary" to="/messages/discover">
            Discover Verified Members
          </Link>
        </div>
      ) : (
        <>
          <ul className="phase6-conversation-list">
          {shown.map((conversation) => (
            <li key={conversation.id}>
              <Link to={`/messages/${conversation.id}`} className="phase6-conversation-card card">
                <ProfileAvatar
                  url={conversation.participant.avatarUrl}
                  name={conversation.participant.displayName}
                  size="md"
                />
                <div className="phase6-conversation-body">
                  <div className="phase6-conversation-top">
                    <strong>
                      {conversation.participant.displayName}
                      {conversation.participant.isVerified && (
                        <span className="phase6-verified-label"> · Verified</span>
                      )}
                    </strong>
                    <span className="phase6-muted">
                      {formatDate(conversation.lastMessageAt ?? conversation.createdAt)}
                    </span>
                  </div>
                  <p className="phase6-preview">
                    {conversation.lastMessagePreview ?? 'No messages yet.'}
                  </p>
                  {!conversation.canSend && (
                    <span className="chip chip-warn">You cannot send messages here</span>
                  )}
                </div>
                {conversation.unreadCount > 0 && (
                  <span className="phase6-unread" aria-label={`${conversation.unreadCount} unread`}>
                    {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                  </span>
                )}
              </Link>
            </li>
          ))}
          </ul>
          {hasMore && (
            <button type="button" className="btn btn-secondary" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Load more conversations'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
