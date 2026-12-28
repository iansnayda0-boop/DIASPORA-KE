import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Search } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatDate } from '../../../utils/formatDate';
import * as messagingService from '../services/messagingService';
import type { ConversationSummary } from '../types';
import '../../../styles/phase6.css';

export default function Inbox() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    messagingService
      .listConversations(1, controller.signal)
      .then((page) => setConversations(page.items))
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'The inbox could not load.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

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
          <p>Open a member profile and choose “Send a message” to start.</p>
          <Link className="btn btn-primary" to="/discover">
            Find members
          </Link>
        </div>
      ) : (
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
                    <strong>{conversation.participant.displayName}</strong>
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
      )}
    </section>
  );
}
