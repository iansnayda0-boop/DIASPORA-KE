import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldBan, Flag } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatDate } from '../../../utils/formatDate';
import BlockUserDialog from '../../safety/components/BlockUserDialog';
import ReportDialog from '../../safety/components/ReportDialog';
import * as messagingService from '../services/messagingService';
import { MESSAGE_MAX_LENGTH, type ConversationSummary, type MessageView } from '../types';
import '../../../styles/phase6.css';

export default function ConversationPage() {
  const { id = '' } = useParams();
  const [conversation, setConversation] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [cursor, setCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [blockOpen, setBlockOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, page] = await Promise.all([
        messagingService.getConversation(id),
        messagingService.listMessages(id),
      ]);
      setConversation(detail);
      // The API returns newest first. The page shows oldest first.
      setMessages([...page.items].reverse());
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      if (page.items.some((message) => !message.isMine && !message.isDeleted)) {
        await messagingService.markRead(id).catch(() => undefined);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The conversation could not load.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  async function loadOlder() {
    if (!cursor) return;
    setLoadingOlder(true);
    try {
      const page = await messagingService.listMessages(id, cursor);
      setMessages((current) => [...[...page.items].reverse(), ...current]);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Older messages could not load.');
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    setError(null);
    try {
      const message = await messagingService.sendMessage(id, content);
      setMessages((current) => [...current, message]);
      setDraft('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The message could not be sent.');
    } finally {
      setSending(false);
    }
  }

  async function remove(message: MessageView) {
    if (!window.confirm('Remove this message? The other person will see that it was removed.')) {
      return;
    }
    try {
      await messagingService.removeMessage(id, message.id);
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id
            ? { ...item, content: null, isDeleted: true }
            : item,
        ),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The message could not be removed.');
    }
  }

  if (loading) return <p>Loading conversation…</p>;

  if (!conversation) {
    return (
      <section>
        {error && <Alert variant="error">{error}</Alert>}
        <p>
          This conversation is not available. <Link to="/messages">Back to messages</Link>
        </p>
      </section>
    );
  }

  return (
    <section className="phase6-conversation-page">
      <header className="phase6-conversation-head">
        <Link to={`/people/${conversation.participant.userId}`} className="phase6-person-link">
          <ProfileAvatar
            url={conversation.participant.avatarUrl}
            name={conversation.participant.displayName}
            size="md"
          />
          <span>
            <strong>{conversation.participant.displayName}</strong>
            {conversation.participant.username && (
              <span className="phase6-muted">@{conversation.participant.username}</span>
            )}
          </span>
        </Link>
        <div className="phase6-head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setBlockOpen(true)}>
            <ShieldBan size={16} aria-hidden="true" /> Block
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setReportMessageId(null);
              setReportOpen(true);
            }}
          >
            <Flag size={16} aria-hidden="true" /> Report member
          </button>
        </div>
      </header>

      {!conversation.canSend && (
        <Alert variant="info">
          You cannot send messages in this conversation. This may be because of a block or an
          account restriction.
        </Alert>
      )}
      {error && <Alert variant="error">{error}</Alert>}

      <div className="phase6-messages" aria-live="polite">
        {hasMore && (
          <button type="button" className="btn btn-secondary" onClick={loadOlder} disabled={loadingOlder}>
            {loadingOlder ? 'Loading…' : 'Load older messages'}
          </button>
        )}
        {messages.length === 0 && <p className="phase6-muted">No messages yet. Say hello.</p>}
        {messages.map((message) => (
          <article
            key={message.id}
            className={`phase6-bubble ${message.isMine ? 'phase6-bubble-mine' : 'phase6-bubble-theirs'}`}
          >
            {message.isDeleted ? (
              <p className="phase6-deleted">This message was removed.</p>
            ) : (
              <p className="phase6-bubble-text">{message.content}</p>
            )}
            <div className="phase6-bubble-meta">
              <span>{formatDate(message.createdAt)}</span>
              {!message.isDeleted && (
                <>
                  <button type="button" className="phase6-link" onClick={() => remove(message)}>
                    Remove
                  </button>
                  {!message.isMine && (
                    <button
                      type="button"
                      className="phase6-link"
                      onClick={() => {
                        setReportMessageId(message.id);
                        setReportOpen(true);
                      }}
                    >
                      Report
                    </button>
                  )}
                </>
              )}
            </div>
          </article>
        ))}
        <div ref={endRef} />
      </div>

      <form className="phase6-composer" onSubmit={send}>
        <label className="sr-only" htmlFor="message-draft">
          Message
        </label>
        <textarea
          id="message-draft"
          className="textarea"
          rows={2}
          maxLength={MESSAGE_MAX_LENGTH}
          value={draft}
          disabled={!conversation.canSend || sending}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={conversation.canSend ? 'Write a message' : 'Sending is not available'}
        />
        <div className="phase6-composer-foot">
          <span className="phase6-muted">
            {draft.length} / {MESSAGE_MAX_LENGTH}
          </span>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!conversation.canSend || sending || draft.trim().length === 0}
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </form>

      {blockOpen && (
        <BlockUserDialog
          userId={conversation.participant.userId}
          displayName={conversation.participant.displayName}
          onClose={() => setBlockOpen(false)}
          onBlocked={() => setConversation((current) => (current ? { ...current, canSend: false } : current))}
        />
      )}
      {reportOpen && (
        <ReportDialog
          targetType={reportMessageId ? 'MESSAGE' : 'USER'}
          targetId={reportMessageId ?? conversation.participant.userId}
          targetLabel={reportMessageId ? 'this message' : conversation.participant.displayName}
          onClose={() => setReportOpen(false)}
        />
      )}
    </section>
  );
}
