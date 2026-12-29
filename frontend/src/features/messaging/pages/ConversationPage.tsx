import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BadgeCheck, Paperclip, ShieldBan, Flag, X } from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import Alert from '../../../components/feedback/Alert';
import { useAuth } from '../../../context/AuthContext';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatDate } from '../../../utils/formatDate';
import { isSupabaseConfigured, supabase } from '../../../services/supabase';
import BlockUserDialog from '../../safety/components/BlockUserDialog';
import ReportDialog from '../../safety/components/ReportDialog';
import * as messagingService from '../services/messagingService';
import {
  ATTACHMENT_ALLOWED_MIME,
  ATTACHMENT_MAX_SIZE,
  MESSAGE_MAX_LENGTH,
  type ConversationSummary,
  type MessageView,
  type MessagingPrivacyView,
} from '../types';
import '../../../styles/phase6.css';

type MessageChange = {
  id?: unknown;
  sender_id?: unknown;
  content?: unknown;
  deleted_at?: unknown;
  edited_at?: unknown;
  created_at?: unknown;
};

function isMessageViewableImage(mimeType: string) {
  return mimeType.startsWith('image/');
}

export default function ConversationPage() {
  const { id = '' } = useParams();
  const { user, emailVerified, me } = useAuth();
  const [conversation, setConversation] = useState<ConversationSummary | null>(null);
  const [privacy, setPrivacy] = useState<MessagingPrivacyView | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [cursor, setCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [realtimeUnavailable, setRealtimeUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const [editingMessage, setEditingMessage] = useState<MessageView | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const channelReadyRef = useRef(false);
  const seenMessageIdsRef = useRef(new Set<string>());
  const typingSentAtRef = useRef(0);
  const typingTimeoutRef = useRef<number | null>(null);
  const shouldStickToBottomRef = useRef(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, page] = await Promise.all([
        messagingService.getConversation(id),
        messagingService.listMessages(id),
      ]);
      setConversation(detail);
      setMessages([...page.items].reverse());
      page.items.forEach((message) => seenMessageIdsRef.current.add(message.id));
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      if (page.items.some((message) => !message.isMine && !message.isDeleted)) {
        try {
          await messagingService.markRead(id);
          window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'Read status could not be updated.');
        }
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
    let active = true;
    messagingService
      .getMessagingPrivacy()
      .then((result) => {
        if (active) setPrivacy(result);
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : 'Messaging privacy could not load.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshLatest = useCallback(async () => {
    const page = await messagingService.listMessages(id);
    const latest = [...page.items].reverse();
    const unseen = latest.filter((message) => !seenMessageIdsRef.current.has(message.id));
    latest.forEach((message) => seenMessageIdsRef.current.add(message.id));
    setMessages((current) => {
      const byId = new Map(current.map((message) => [message.id, message]));
      for (const message of latest) byId.set(message.id, message);
      return [...byId.values()].sort((left, right) =>
        left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
      );
    });
    return unseen;
  }, [id]);

  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id || !conversation || !privacy) return;

    let peerTypingTimer: number | null = null;
    const channel = supabase.channel(`messaging:${id}`, {
      config: {
        private: true,
        broadcast: { self: false },
        presence: { key: user.id },
      },
    });
    channelRef.current = channel;

    channel
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
        (payload) => {
          const row = payload.new as MessageChange;
          const messageId = row.id;
          if (typeof messageId !== 'string' || row.sender_id === user.id) return;
          void refreshLatest()
            .then(() => messagingService.markMessageRead(messageId))
            .then(() => window.dispatchEvent(new CustomEvent('diaspora:messages-updated')))
            .catch((caught: unknown) => {
              setError(caught instanceof Error ? caught.message : 'A new message could not be loaded.');
            });
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
        (payload) => {
          const row = payload.new as MessageChange;
          if (typeof row.id !== 'string') return;
          setMessages((current) =>
            current.map((message) =>
              message.id === row.id
                ? {
                    ...message,
                    content: typeof row.content === 'string' ? row.content : null,
                    isDeleted: row.deleted_at !== null,
                    deletedAt: typeof row.deleted_at === 'string' ? row.deleted_at : null,
                    editedAt: typeof row.edited_at === 'string' ? row.edited_at : null,
                  }
                : message,
            ),
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'message_reads', filter: `user_id=eq.${conversation.participant.userId}` },
        (payload) => {
          const row = payload.new as { message_id?: unknown };
          if (typeof row.message_id !== 'string') return;
          setMessages((current) =>
            current.map((message) =>
              message.id === row.message_id && message.isMine ? { ...message, isRead: true } : message,
            ),
          );
          window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
        },
      )
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const event = payload as { typing?: unknown };
        setPeerTyping(event.typing === true);
        if (peerTypingTimer !== null) window.clearTimeout(peerTypingTimer);
        if (event.typing === true) {
          peerTypingTimer = window.setTimeout(() => setPeerTyping(false), 2500);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        setPeerOnline(
          Object.prototype.hasOwnProperty.call(channel.presenceState(), conversation.participant.userId),
        );
      })
    .subscribe((status, subscriptionError) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeUnavailable(false);
          channelReadyRef.current = true;
          if (privacy.showOnlineStatus) {
            void channel.track({ onlineAt: new Date().toISOString() }).catch((caught: unknown) => {
              console.error('[messaging] presence tracking failed', caught);
            });
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeUnavailable(true);
          channelReadyRef.current = false;
        console.error('[messaging] realtime subscription unavailable', {
          conversationId: id,
          status,
          message: subscriptionError?.message,
        });
        }
      });

    return () => {
      channelReadyRef.current = false;
      channelRef.current = null;
      if (peerTypingTimer !== null) window.clearTimeout(peerTypingTimer);
      if (typingTimeoutRef.current !== null) window.clearTimeout(typingTimeoutRef.current);
      void supabase.removeChannel(channel);
    };
  }, [conversation, id, privacy, refreshLatest, user?.id]);

  useEffect(() => {
    if (!realtimeUnavailable) return;

    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (!active || refreshing) return;
      refreshing = true;
      try {
        const unseen = await refreshLatest();
        if (unseen.some((message) => !message.isMine && !message.isDeleted)) {
          await messagingService.markRead(id);
          if (active) {
            window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
          }
        }
      } catch (caught) {
        console.warn('[messaging] fallback message refresh failed', {
          conversationId: id,
          message: caught instanceof Error ? caught.message : 'unknown error',
        });
      } finally {
        refreshing = false;
      }
    };

    void refresh();
    const interval = window.setInterval(() => void refresh(), 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [id, realtimeUnavailable, refreshLatest]);

  useEffect(() => {
    if (!selectedFile) {
      setFilePreviewUrl(null);
      return;
    }
    if (!selectedFile.type.startsWith('image/')) {
      setFilePreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setFilePreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  useEffect(() => {
    if (shouldStickToBottomRef.current) {
      endRef.current?.scrollIntoView({ block: 'end' });
    }
  }, [messages]);

  async function loadOlder() {
    if (!cursor || !messagesRef.current) return;
    setLoadingOlder(true);
    const container = messagesRef.current;
    const previousHeight = container.scrollHeight;
    try {
      const page = await messagingService.listMessages(id, cursor);
      setMessages((current) => [...[...page.items].reverse(), ...current]);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      shouldStickToBottomRef.current = false;
      window.requestAnimationFrame(() => {
        container.scrollTop += container.scrollHeight - previousHeight;
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Older messages could not load.');
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if ((!content && !selectedFile) || sending || !conversation?.canSend) return;
    if (selectedFile && !conversation.canAttach) {
      setError('The recipient does not accept file attachments.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      if (editingMessage) {
        const updated = await messagingService.editMessage(id, editingMessage.id, content);
        setMessages((current) => current.map((message) => message.id === updated.id ? updated : message));
        setEditingMessage(null);
      } else if (selectedFile) {
        if (!user?.id || !isSupabaseConfigured) {
          throw new Error('File uploads are not configured for this application.');
        }
        const path = `${id}/${user.id}/${crypto.randomUUID()}`;
        const { error: uploadError } = await supabase.storage
          .from('message-attachments')
          .upload(path, selectedFile, {
            upsert: false,
            contentType: selectedFile.type,
            cacheControl: '3600',
          });
        if (uploadError) throw new Error(uploadError.message);
        try {
          const message = await messagingService.addMessageAttachment(
            id,
            path,
            selectedFile.name,
            selectedFile.type,
            selectedFile.size,
            content || undefined,
            replyTo?.id,
          );
          setMessages((current) => [...current, message]);
          setSelectedFile(null);
          setReplyTo(null);
        } catch (caught) {
          const { error: cleanupError } = await supabase.storage
            .from('message-attachments')
            .remove([path]);
          if (cleanupError) {
            console.error('[messaging] orphaned upload cleanup failed', {
              path,
              message: cleanupError.message,
            });
          }
          throw caught;
        }
      } else {
        const message = await messagingService.sendMessage(id, content, replyTo?.id);
        setMessages((current) => [...current, message]);
        setReplyTo(null);
      }
      setDraft('');
      setSelectedFile(null);
      shouldStickToBottomRef.current = true;
      window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The message could not be sent.');
    } finally {
      setSending(false);
    }
  }

  function onDraftChange(value: string) {
    setDraft(value);
    if (!conversation?.canSend || !channelReadyRef.current || !channelRef.current) return;
    const now = Date.now();
    if (value.trim() && now - typingSentAtRef.current > 900) {
      typingSentAtRef.current = now;
      void channelRef.current
        .send({ type: 'broadcast', event: 'typing', payload: { typing: true } })
        .then((status) => {
          if (status !== 'ok') console.error('[messaging] typing broadcast was not delivered', { status });
        })
        .catch((caught: unknown) => console.error('[messaging] typing broadcast failed', caught));
    }
    if (typingTimeoutRef.current !== null) window.clearTimeout(typingTimeoutRef.current);
    if (value.trim()) {
      typingTimeoutRef.current = window.setTimeout(() => {
        const channel = channelRef.current;
        if (channel && channelReadyRef.current) {
          void channel
            .send({ type: 'broadcast', event: 'typing', payload: { typing: false } })
            .catch((caught: unknown) => console.error('[messaging] typing stop failed', caught));
        }
      }, 1200);
    }
  }

  function selectFile(file: File | undefined) {
    if (!file) return;
    if (!ATTACHMENT_ALLOWED_MIME.some((mime) => mime === file.type)) {
      setError('Choose an image, PDF, text, or Word document attachment.');
      return;
    }
    if (file.size < 1 || file.size > ATTACHMENT_MAX_SIZE) {
      setError('Attachments must be smaller than 10 MB.');
      return;
    }
    setError(null);
    setSelectedFile(file);
  }

  async function remove(message: MessageView) {
    if (!message.isMine || !window.confirm('Remove this message? The other person will see that it was removed.')) {
      return;
    }
    try {
      await messagingService.removeMessage(id, message.id);
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id ? { ...item, content: null, isDeleted: true, attachments: [] } : item,
        ),
      );
      window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The message could not be removed.');
    }
  }

  function beginEdit(message: MessageView) {
    setEditingMessage(message);
    setReplyTo(null);
    setDraft(message.content ?? '');
    textareaRef.current?.focus();
  }

  function onComposerKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  if (loading) return <p role="status">Loading conversation…</p>;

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
            <strong>
              {conversation.participant.displayName}
              {conversation.participant.isVerified && (
                <BadgeCheck size={15} aria-label="Verified member" className="verified-badge" />
              )}
            </strong>
            {conversation.participant.username && (
              <span className="phase6-muted">@{conversation.participant.username}</span>
            )}
            {(peerOnline || conversation.participant.isOnline) && (
              <span className="phase6-presence">Online</span>
            )}
            {!peerOnline && !conversation.participant.isOnline && conversation.participant.lastSeenAt && (
              <span className="phase6-muted">Last seen {formatDate(conversation.participant.lastSeenAt)}</span>
            )}
          </span>
        </Link>
        <div className="phase6-head-actions">
          <Link to="/messages" className="btn btn-secondary">Back to messages</Link>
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
          {!emailVerified ? (
            <>
              Verify your email address before sending messages.{' '}
              <Link to={`/verify-email?email=${encodeURIComponent(user?.email ?? '')}`}>
                Verify email
              </Link>
            </>
          ) : me?.user.restriction ? (
            <>
              Messaging is disabled by an account restriction.{' '}
              <Link to="/account/restricted">Review account status</Link>
            </>
          ) : (
            'Sending is unavailable because of the current conversation permissions. A block or the recipient’s messaging settings may prevent messages.'
          )}
        </Alert>
      )}
      {conversation.canSend && !conversation.canAttach && (
        <p className="phase6-muted">The recipient does not accept file attachments.</p>
      )}
      {realtimeUnavailable && (
        <Alert variant="info">
          Live updates are unavailable. This conversation will check for new messages every few seconds.
        </Alert>
      )}
      {error && <Alert variant="error">{error}</Alert>}

      <div
        ref={messagesRef}
        className="phase6-messages"
        aria-live="polite"
        onScroll={(event) => {
          const element = event.currentTarget;
          shouldStickToBottomRef.current =
            element.scrollHeight - element.scrollTop - element.clientHeight < 80;
        }}
      >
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
              <>
                {message.replyToMessageId && (
                  <p className="phase6-replying">
                    Reply to {messages.find((item) => item.id === message.replyToMessageId)?.content ?? 'a message'}
                  </p>
                )}
                {message.content && <p className="phase6-bubble-text">{message.content}</p>}
                {(message.attachments ?? []).map((attachment) => (
                  <div className="phase6-message-attachment" key={attachment.id}>
                    {isMessageViewableImage(attachment.mimeType) && attachment.url ? (
                      <a href={attachment.url} target="_blank" rel="noreferrer">
                        <img
                          className="phase6-image-attachment"
                          src={attachment.url}
                          alt={`Attachment: ${attachment.originalFilename}`}
                        />
                      </a>
                    ) : attachment.url ? (
                      <a href={attachment.url} target="_blank" rel="noreferrer">
                        {attachment.originalFilename}
                      </a>
                    ) : (
                      <span>{attachment.originalFilename} (unavailable)</span>
                    )}
                    <span className="phase6-muted">{Math.ceil(attachment.fileSize / 1024)} KB</span>
                  </div>
                ))}
              </>
            )}
            <div className="phase6-bubble-meta">
              <span>{formatDate(message.createdAt)}</span>
              {message.editedAt && !message.isDeleted && <span>Edited</span>}
              {!message.isDeleted && (
                <>
                  {message.isMine ? (
                    <>
                      <button type="button" className="phase6-link" onClick={() => beginEdit(message)}>
                        Edit
                      </button>
                      <button type="button" className="phase6-link" onClick={() => void remove(message)}>
                        Remove
                      </button>
                      {message.isRead && <span aria-label="Read">Seen</span>}
                    </>
                  ) : (
                    <>
                      <button type="button" className="phase6-link" onClick={() => setReplyTo(message)}>
                        Reply
                      </button>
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
                    </>
                  )}
                </>
              )}
            </div>
          </article>
        ))}
        <div ref={endRef} />
      </div>
      <p className="phase6-typing" aria-live="polite">
        {peerTyping ? `${conversation.participant.displayName} is typing…` : ''}
      </p>

      <form className="phase6-composer" onSubmit={send}>
        {replyTo && (
          <div className="phase6-replying">
            <span>Replying to {replyTo.content ?? 'message'}</span>
            <button type="button" className="phase6-link" onClick={() => setReplyTo(null)} aria-label="Cancel reply">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        {editingMessage && (
          <div className="phase6-replying">
            <span>Editing your message</span>
            <button
              type="button"
              className="phase6-link"
              onClick={() => {
                setEditingMessage(null);
                setDraft('');
              }}
              aria-label="Cancel edit"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        {selectedFile && (
          <div className="phase6-replying">
            <span>
              {filePreviewUrl && (
                <img className="phase6-file-preview" src={filePreviewUrl} alt="Selected attachment preview" />
              )}
              {selectedFile.name}
            </span>
            <button
              type="button"
              className="phase6-link"
              onClick={() => setSelectedFile(null)}
              aria-label="Remove selected attachment"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        <label className="sr-only" htmlFor="message-draft">Message</label>
        <textarea
          ref={textareaRef}
          id="message-draft"
          className="textarea"
          rows={2}
          maxLength={MESSAGE_MAX_LENGTH}
          value={draft}
          disabled={!conversation.canSend || sending || Boolean(editingMessage && selectedFile)}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={onComposerKeyDown}
          placeholder={conversation.canSend ? 'Write a message' : 'Sending is not available'}
        />
        <div className="phase6-composer-foot">
          <div className="phase6-composer-actions">
            <label className={`btn btn-secondary ${!conversation.canSend || !conversation.canAttach || sending || Boolean(editingMessage) ? 'is-disabled' : ''}`}>
              <Paperclip size={16} aria-hidden="true" />
              Attach
              <input
                className="sr-only"
                type="file"
                accept={ATTACHMENT_ALLOWED_MIME.join(',')}
                disabled={!conversation.canSend || !conversation.canAttach || sending || Boolean(editingMessage)}
                onChange={(event) => {
                  selectFile(event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            <span className="phase6-muted">
              {draft.length} / {MESSAGE_MAX_LENGTH}
            </span>
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={
              !conversation.canSend ||
              sending ||
              (!draft.trim() && !selectedFile) ||
              Boolean(editingMessage && !draft.trim())
            }
          >
            {sending ? (selectedFile ? 'Uploading…' : 'Sending…') : editingMessage ? 'Save edit' : 'Send'}
          </button>
        </div>
        {sending && selectedFile && <progress aria-label="Uploading attachment" />}
      </form>

      {blockOpen && (
        <BlockUserDialog
          userId={conversation.participant.userId}
          displayName={conversation.participant.displayName}
          onClose={() => setBlockOpen(false)}
          onBlocked={() =>
            setConversation((current) =>
              current ? { ...current, canSend: false, canAttach: false } : current,
            )
          }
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
