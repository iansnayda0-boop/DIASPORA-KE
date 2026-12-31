import { useCallback, useEffect, useMemo, useRef, useState, Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Flag,
  MoreVertical,
  RefreshCw,
  Search,
  Settings,
  ShieldBan,
  UserRound,
  X,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import Alert from '../../../components/feedback/Alert';
import { useAuth } from '../../../context/AuthContext';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { isSupabaseConfigured, supabase } from '../../../services/supabase';
import BlockUserDialog from '../../safety/components/BlockUserDialog';
import ReportDialog from '../../safety/components/ReportDialog';
import * as messagingService from '../services/messagingService';
import {
  ATTACHMENT_ALLOWED_MIME,
  ATTACHMENT_MAX_SIZE,
  type ConversationSummary,
  type MessageView,
  type MessagingPrivacyView,
} from '../types';
import {
  dayKey,
  formatConversationTime,
  formatDateSeparator,
} from '../utils/format';
import MessageBubble from './MessageBubble';
import MessageComposer from './MessageComposer';

type MessageChange = {
  id?: unknown;
  sender_id?: unknown;
  content?: unknown;
  deleted_at?: unknown;
  edited_at?: unknown;
  created_at?: unknown;
};

type ReactionChange = {
  message_id?: unknown;
  user_id?: unknown;
  emoji?: unknown;
};

interface Props {
  conversationId: string;
}

export default function ConversationPanel({ conversationId: id }: Props) {
  const { user, emailVerified, me } = useAuth();
  const [conversation, setConversation] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [cursor, setCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [realtimeUnavailable, setRealtimeUnavailable] = useState(false);
  const [realtimeAttempt, setRealtimeAttempt] = useState(0);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [messageLoadError, setMessageLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reactionLoadError, setReactionLoadError] = useState<string | null>(null);
  const [retryingReactions, setRetryingReactions] = useState(false);
  const [draft, setDraft] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const [editingMessage, setEditingMessage] = useState<MessageView | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const channelReadyRef = useRef(false);
  const seenMessageIdsRef = useRef(new Set<string>());
  const typingSentAtRef = useRef(0);
  const typingTimeoutRef = useRef<number | null>(null);
  const shouldStickToBottomRef = useRef(true);
  const privacyRef = useRef<MessagingPrivacyView | null>(null);
  const sendKeyRef = useRef<{ signature: string; id: string } | null>(null);

  const loadMessages = useCallback(async () => {
    setMessageLoadError(null);
    try {
      const page = await messagingService.listMessages(id);
      const chronological = [...page.items].reverse();
      setMessages(chronological);
      setReactionLoadError(page.reactionLoadError);
      seenMessageIdsRef.current = new Set(chronological.map((message) => message.id));
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      if (page.items.some((message) => !message.isMine && !message.isDeleted)) {
        try {
          await messagingService.markRead(id);
          window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
        } catch (caught) {
          console.warn('[messaging] read status could not be updated', {
            message: caught instanceof Error ? caught.message : 'unknown error',
          });
        }
      }
    } catch (caught) {
      setMessageLoadError(
        caught instanceof Error ? caught.message : 'The messages could not be loaded.',
      );
    }
  }, [id]);

  const load = useCallback(async () => {
    setLoading(true);
    setConversationError(null);
    setError(null);
    let detail: ConversationSummary;
    try {
      detail = await messagingService.getConversation(id);
    } catch (caught) {
      setConversation(null);
      setConversationError(
        caught instanceof Error ? caught.message : 'The conversation could not be loaded.',
      );
      setLoading(false);
      return;
    }
    setConversation(detail);
    await loadMessages();
    setLoading(false);
  }, [id, loadMessages]);

  useEffect(() => {
    setRealtimeAttempt(0);
    setRealtimeUnavailable(false);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let active = true;
    messagingService
      .getMessagingPrivacy()
      .then((result) => {
        if (!active) return;
        privacyRef.current = result;
      })
      .catch(() => {
        // Privacy settings are optional for displaying the conversation.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const refreshLatest = useCallback(async () => {
    const page = await messagingService.listMessages(id);
    setReactionLoadError(page.reactionLoadError);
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
    if (!isSupabaseConfigured || !user?.id || !conversation) return;

    let active = true;
    let peerTypingTimer: number | null = null;

    const applyReactionDelta = (
      messageId: string,
      emoji: string,
      delta: 1 | -1,
    ) => {
      setMessages((current) =>
        current.map((message) => {
          if (message.id !== messageId) return message;
          const reactions = [...(message.reactions ?? [])];
          const index = reactions.findIndex((item) => item.emoji === emoji);
          const currentReaction = index >= 0 ? reactions[index] : undefined;
          if (delta > 0) {
            if (currentReaction) {
              reactions[index] = { ...currentReaction, count: currentReaction.count + 1 };
            } else {
              reactions.push({ emoji, count: 1, mine: false });
            }
          } else if (currentReaction) {
            const next = { ...currentReaction, count: currentReaction.count - 1 };
            if (next.count <= 0) reactions.splice(index, 1);
            else reactions[index] = next;
          }
          return { ...message, reactions };
        }),
      );
    };

    const channel = supabase.channel(`messaging:${id}`, {
      config: { private: true, broadcast: { self: false }, presence: { key: user.id } },
    });
    channelRef.current = channel;

    channel
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
        (payload) => {
          const row = payload.new as MessageChange;
          if (typeof row.id !== 'string' || row.sender_id === user.id) return;
          void refreshLatest()
            .then(() => messagingService.markMessageRead(row.id as string))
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
                    attachments: row.deleted_at !== null ? [] : message.attachments,
                    reactions: row.deleted_at !== null ? [] : message.reactions,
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_reactions' },
        (payload) => {
          const isDelete = payload.eventType === 'DELETE';
          const row = (isDelete ? payload.old : payload.new) as ReactionChange;
          if (
            typeof row.message_id !== 'string' ||
            typeof row.emoji !== 'string' ||
            typeof row.user_id !== 'string'
          ) {
            return;
          }
          // The member's own reaction is applied from the API response.
          if (row.user_id === user.id) return;
          applyReactionDelta(row.message_id, row.emoji, isDelete ? -1 : 1);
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
      .subscribe((status) => {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          setRealtimeUnavailable(false);
          setRealtimeAttempt(0);
          channelReadyRef.current = true;
          if (privacyRef.current?.showOnlineStatus !== false) {
            void channel.track({ onlineAt: new Date().toISOString() }).catch(() => {
              // Presence is best-effort and never blocks messaging.
            });
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeUnavailable(true);
          channelReadyRef.current = false;
        }
      });

    return () => {
      active = false;
      channelReadyRef.current = false;
      channelRef.current = null;
      if (peerTypingTimer !== null) window.clearTimeout(peerTypingTimer);
      if (typingTimeoutRef.current !== null) window.clearTimeout(typingTimeoutRef.current);
      void supabase.removeChannel(channel);
    };
  }, [conversation, id, realtimeAttempt, refreshLatest, user?.id]);

  // Retry realtime with backoff after a temporary failure.
  useEffect(() => {
    if (!realtimeUnavailable || !conversation) return;
    const delay = Math.min(30000, 5000 * Math.max(1, realtimeAttempt + 1));
    const timer = window.setTimeout(() => setRealtimeAttempt((current) => current + 1), delay);
    return () => window.clearTimeout(timer);
  }, [conversation, realtimeAttempt, realtimeUnavailable]);

  // Polling fallback when realtime is unavailable.
  useEffect(() => {
    if (!realtimeUnavailable || !conversation) return;
    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (!active || refreshing) return;
      refreshing = true;
      try {
        const unseen = await refreshLatest();
        if (unseen.some((message) => !message.isMine && !message.isDeleted)) {
          await messagingService.markRead(id);
          if (active) window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
        }
      } catch (caught) {
        console.warn('[messaging] fallback refresh failed', {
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
  }, [conversation, id, realtimeUnavailable, refreshLatest]);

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

  const messagesById = useMemo(
    () => new Map(messages.map((message) => [message.id, message])),
    [messages],
  );

  const visibleMessages = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    if (!needle) return messages;
    return messages.filter(
      (message) => !message.isDeleted && (message.content ?? '').toLowerCase().includes(needle),
    );
  }, [messages, searchTerm]);

  const searchMatchCount = searchTerm.trim() ? visibleMessages.length : null;

  async function loadOlder() {
    if (!cursor || !messagesRef.current) return;
    setLoadingOlder(true);
    const container = messagesRef.current;
    const previousHeight = container.scrollHeight;
    try {
      const page = await messagingService.listMessages(id, cursor);
      setReactionLoadError(page.reactionLoadError);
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

  async function retryMessageReactions() {
    if (retryingReactions) return;
    setRetryingReactions(true);
    try {
      const groups = await messagingService.getMessageReactions(
        messages.filter((message) => !message.isDeleted).map((message) => message.id),
      );
      const reactionsByMessage = new Map(groups.map((group) => [group.messageId, group.reactions]));
      setMessages((current) => current.map((message) => ({
        ...message,
        reactions: reactionsByMessage.get(message.id) ?? [],
      })));
      setReactionLoadError(null);
    } catch (caught) {
      setReactionLoadError(
        caught instanceof Error ? caught.message : 'Message reactions could not be loaded.',
      );
    } finally {
      setRetryingReactions(false);
    }
  }

  async function send() {
    const content = draft.trim();
    if ((!content && !selectedFile) || sending || !conversation?.canSend) return;
    if (editingMessage && !content) return;
    if (selectedFile && !conversation.canAttach) {
      setError('The recipient does not accept file attachments.');
      return;
    }
    setSending(true);
    setError(null);
    // Reuse the same id when the same draft is retried so a send that reached
    // the database but timed out does not create a duplicate message.
    const signature = JSON.stringify([
      editingMessage?.id ?? null,
      content,
      replyTo?.id ?? null,
      selectedFile ? `${selectedFile.name}:${selectedFile.size}` : null,
    ]);
    if (!editingMessage && sendKeyRef.current?.signature !== signature) {
      sendKeyRef.current = { signature, id: crypto.randomUUID() };
    }
    const clientMessageId = editingMessage ? undefined : sendKeyRef.current?.id;
    try {
      if (editingMessage) {
        const updated = await messagingService.editMessage(id, editingMessage.id, content);
        setMessages((current) =>
          current.map((message) =>
            message.id === updated.id
              ? {
                  ...message,
                  ...updated,
                  attachments: message.attachments ?? [],
                  reactions: message.reactions ?? [],
                }
              : message,
          ),
        );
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
            clientMessageId,
          );
          setMessages((current) => [...current, { ...message, reactions: [] }]);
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
        const message = await messagingService.sendMessage(
          id,
          content,
          replyTo?.id,
          clientMessageId,
        );
        setMessages((current) => [...current, { ...message, reactions: [] }]);
        setReplyTo(null);
      }
      if (!editingMessage) sendKeyRef.current = null;
      setDraft('');
      setSelectedFile(null);
      shouldStickToBottomRef.current = true;
      window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : 'The message could not be sent.';
      setError(detail);
      if (/block|privacy|available|verif|restrict/i.test(detail)) {
        try {
          setConversation(await messagingService.getConversation(id));
        } catch {
          // Keep the current permission state when it cannot be refreshed.
        }
      }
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
        .catch(() => {
          // Typing indicators are best-effort.
        });
    }
    if (typingTimeoutRef.current !== null) window.clearTimeout(typingTimeoutRef.current);
    if (value.trim()) {
      typingTimeoutRef.current = window.setTimeout(() => {
        const channel = channelRef.current;
        if (channel && channelReadyRef.current) {
          void channel
            .send({ type: 'broadcast', event: 'typing', payload: { typing: false } })
            .catch(() => undefined);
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
    if (
      !message.isMine ||
      !window.confirm('Remove this message? The other person will see that it was removed.')
    ) {
      return;
    }
    setError(null);
    try {
      await messagingService.removeMessage(id, message.id);
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id
            ? { ...item, content: null, isDeleted: true, attachments: [], reactions: [] }
            : item,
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
    window.requestAnimationFrame(() => document.getElementById('msg-composer-input')?.focus());
  }

  async function toggleReaction(message: MessageView, emoji: string) {
    setError(null);
    try {
      const reactions = await messagingService.toggleMessageReaction(message.id, emoji);
      setMessages((current) =>
        current.map((item) => (item.id === message.id ? { ...item, reactions } : item)),
      );
      setReactionLoadError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The reaction could not be updated.');
    }
  }

  if (loading) {
    return (
      <div className="msg-panel-state">
        <p role="status">Loading conversation…</p>
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="msg-panel-state">
        {conversationError ? <Alert variant="error">{conversationError}</Alert> : null}
        <p>
          This conversation is not available.{' '}
          <Link to="/messages">Back to conversations</Link>
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }

  const participant = conversation.participant;
  let sendUnavailableNotice: ReactNode = null;
  if (!conversation.canSend) {
    if (!emailVerified) {
      sendUnavailableNotice = (
        <>
          Verify your email address before sending messages.{' '}
          <Link to={`/verify-email?email=${encodeURIComponent(user?.email ?? '')}`}>
            Verify email
          </Link>
        </>
      );
    } else if (me?.user.restriction) {
      sendUnavailableNotice = (
        <>
          Messaging is disabled by an account restriction.{' '}
          <Link to="/account/restricted">Review account status</Link>
        </>
      );
    } else {
      switch (conversation.sendBlockedReason) {
        case 'BLOCKED':
          sendUnavailableNotice =
            'A block between you and this member prevents messages. Earlier messages remain available.';
          break;
        case 'RECIPIENT_PRIVACY':
          sendUnavailableNotice =
            'This member’s messaging privacy settings do not accept messages from you right now.';
          break;
        case 'RECIPIENT_UNAVAILABLE':
          sendUnavailableNotice = 'This member is not available for messages right now.';
          break;
        case 'CONVERSATION_NOT_ACTIVE':
          sendUnavailableNotice = 'This conversation is no longer active.';
          break;
        case 'MESSAGING_RESTRICTED':
          sendUnavailableNotice = (
            <>
              Messaging is disabled by an account restriction.{' '}
              <Link to="/account/restricted">Review account status</Link>
            </>
          );
          break;
        case 'EMAIL_NOT_VERIFIED':
          sendUnavailableNotice = (
            <>
              Verify your email address before sending messages.{' '}
              <Link to={`/verify-email?email=${encodeURIComponent(user?.email ?? '')}`}>
                Verify email
              </Link>
            </>
          );
          break;
        default:
          sendUnavailableNotice =
            'Sending is unavailable because this conversation does not currently allow messages.';
      }
    }
  }
  const isOnline = peerOnline || participant.isOnline;
  const showLastSeen = !isOnline && participant.lastSeenAt;
  const subParts: string[] = [];
  if (participant.username) subParts.push(`@${participant.username}`);
  if (isOnline) subParts.push('Online');
  else if (showLastSeen) subParts.push(`Last seen ${formatConversationTime(participant.lastSeenAt)}`);

  let lastDay = '';

  return (
    <section className="msg-chat" aria-label={`Conversation with ${participant.displayName}`}>
      <header className="msg-chat-head">
        <Link to="/messages" className="msg-back-btn" aria-label="Back to conversations">
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>

        <Link to={`/people/${participant.userId}`} className="msg-chat-person">
          <span className="msg-conv-avatar msg-chat-avatar">
            <ProfileAvatar url={participant.avatarUrl} name={participant.displayName} size="md" />
            {isOnline ? <span className="msg-online-dot" aria-label="Online" /> : null}
          </span>
          <span className="msg-chat-identity">
            <span className="msg-chat-name">
              {participant.displayName}
              {participant.isVerified ? (
                <BadgeCheck size={16} className="verified-badge" aria-label="Verified member" />
              ) : null}
            </span>
            <span className="msg-chat-sub">
              {subParts.length > 0 ? subParts.join(' · ') : participant.occupation ?? 'Diaspora member'}
            </span>
          </span>
        </Link>

        <div className="msg-chat-actions">
          <button
            type="button"
            className={`msg-icon-btn${searchOpen ? ' is-active' : ''}`}
            aria-label="Search in conversation"
            aria-pressed={searchOpen}
            title="Search in conversation"
            onClick={() => {
              setSearchOpen((current) => {
                const next = !current;
                if (!next) setSearchTerm('');
                return next;
              });
            }}
          >
            <Search size={19} aria-hidden="true" />
          </button>
          <div className="msg-chat-menu-wrap" ref={headerMenuRef}>
            <button
              type="button"
              className="msg-icon-btn"
              aria-label="Conversation options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((current) => !current)}
            >
              <MoreVertical size={19} aria-hidden="true" />
            </button>
            {menuOpen ? (
              <div className="msg-dropdown msg-dropdown-right" role="menu">
                <Link
                  to={`/people/${participant.userId}`}
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                >
                  <UserRound size={16} aria-hidden="true" />
                  View profile
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    void load();
                  }}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  Refresh conversation
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setBlockOpen(true);
                  }}
                >
                  <ShieldBan size={16} aria-hidden="true" />
                  Block member
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setReportMessageId(null);
                    setReportOpen(true);
                  }}
                >
                  <Flag size={16} aria-hidden="true" />
                  Report member
                </button>
                <Link to="/settings/messaging" role="menuitem" onClick={() => setMenuOpen(false)}>
                  <Settings size={16} aria-hidden="true" />
                  Messaging settings
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {searchOpen ? (
        <div className="msg-chat-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search in this conversation"
            aria-label="Search in this conversation"
            autoFocus
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
          {searchMatchCount !== null ? (
            <span className="msg-search-count">
              {searchMatchCount} {searchMatchCount === 1 ? 'result' : 'results'}
            </span>
          ) : null}
          <button
            type="button"
            className="msg-search-clear"
            aria-label="Close conversation search"
            onClick={() => {
              setSearchOpen(false);
              setSearchTerm('');
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="msg-chat-notices">
        {sendUnavailableNotice ? <Alert variant="info">{sendUnavailableNotice}</Alert> : null}
        {messageLoadError ? (
          <Alert variant="error">
            {messageLoadError}{' '}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void loadMessages()}
            >
              Retry messages
            </button>
          </Alert>
        ) : null}
        {conversation.canSend && !conversation.canAttach ? (
          <p className="msg-muted msg-inline-note">
            The recipient does not accept file attachments.
          </p>
        ) : null}
        {realtimeUnavailable ? (
          <Alert variant="info">
            Live updates are unavailable. This conversation checks for new messages every few seconds.
          </Alert>
        ) : null}
        {reactionLoadError ? (
          <Alert variant="error">
            {reactionLoadError}{' '}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void retryMessageReactions()}
              disabled={retryingReactions}
            >
              {retryingReactions ? 'Retrying…' : 'Retry reactions'}
            </button>
          </Alert>
        ) : null}
        {error ? <Alert variant="error">{error}</Alert> : null}
      </div>

      <div
        ref={messagesRef}
        className="msg-messages"
        aria-live="polite"
        onScroll={(event) => {
          const element = event.currentTarget;
          shouldStickToBottomRef.current =
            element.scrollHeight - element.scrollTop - element.clientHeight < 80;
        }}
      >
        {hasMore ? (
          <button
            type="button"
            className="btn btn-secondary msg-load-older"
            onClick={() => void loadOlder()}
            disabled={loadingOlder}
          >
            {loadingOlder ? 'Loading…' : 'Load older messages'}
          </button>
        ) : null}

        {visibleMessages.length === 0 && !messageLoadError ? (
          <p className="msg-messages-empty">
            {searchTerm.trim()
              ? `No messages match “${searchTerm.trim()}”.`
              : 'No messages yet. Say hello.'}
          </p>
        ) : null}

        {visibleMessages.map((message) => {
          const key = dayKey(message.createdAt);
          const showSeparator = key !== lastDay;
          lastDay = key;
          return (
            <Fragment key={message.id}>
              {showSeparator ? (
                <div className="msg-date-separator">
                  <span>{formatDateSeparator(message.createdAt)}</span>
                </div>
              ) : null}
              <MessageBubble
                message={message}
                parentMessage={
                  message.replyToMessageId ? messagesById.get(message.replyToMessageId) ?? null : null
                }
                searchTerm={searchTerm}
                onReply={(target) => {
                  setReplyTo(target);
                  setEditingMessage(null);
                  window.requestAnimationFrame(() =>
                    document.getElementById('msg-composer-input')?.focus(),
                  );
                }}
                onEdit={beginEdit}
                onRemove={(target) => void remove(target)}
                onReport={(target) => {
                  setReportMessageId(target.id);
                  setReportOpen(true);
                }}
                onReact={(target, emoji) => void toggleReaction(target, emoji)}
              />
            </Fragment>
          );
        })}
        <div ref={endRef} />
      </div>

      <p className="msg-typing" aria-live="polite">
        {peerTyping ? `${participant.displayName} is typing…` : ''}
      </p>

      <MessageComposer
        draft={draft}
        onDraftChange={onDraftChange}
        onSubmit={() => void send()}
        sending={sending}
        canSend={conversation.canSend}
        canAttach={conversation.canAttach}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        editingMessage={editingMessage}
        onCancelEdit={() => {
          setEditingMessage(null);
          setDraft('');
        }}
        selectedFile={selectedFile}
        filePreviewUrl={filePreviewUrl}
        onSelectFile={selectFile}
        onClearFile={() => setSelectedFile(null)}
      />

      {blockOpen ? (
        <BlockUserDialog
          userId={participant.userId}
          displayName={participant.displayName}
          onClose={() => setBlockOpen(false)}
          onBlocked={() => {
            setConversation((current) =>
              current ? { ...current, canSend: false, canAttach: false } : current,
            );
            window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
          }}
        />
      ) : null}
      {reportOpen ? (
        <ReportDialog
          targetType={reportMessageId ? 'MESSAGE' : 'USER'}
          targetId={reportMessageId ?? participant.userId}
          targetLabel={reportMessageId ? 'this message' : participant.displayName}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </section>
  );
}
