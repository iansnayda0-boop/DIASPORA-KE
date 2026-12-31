import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  BadgeCheck,
  Check,
  MoreVertical,
  Star,
  UserRound,
} from 'lucide-react';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { useMessaging } from '../context/MessagingContext';
import type { ConversationSummary } from '../types';
import { formatConversationTime } from '../utils/format';

interface Props {
  conversation: ConversationSummary;
  active: boolean;
}

export default function ConversationItem({ conversation, active }: Props) {
  const {
    favouriteConversation,
    archiveConversation,
    markConversationRead,
    setError,
  } = useMessaging();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef<HTMLLIElement>(null);
  const participant = conversation.participant;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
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

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      setMenuOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The conversation could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li
      className={`msg-conv-item${active ? ' is-active' : ''}`}
      ref={wrapRef}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
    >
      <Link
        to={`/messages/${conversation.id}`}
        className="msg-conv-link"
        aria-current={active ? 'page' : undefined}
      >
        <span className="msg-conv-avatar">
          <ProfileAvatar url={participant.avatarUrl} name={participant.displayName} size="md" />
          {participant.isOnline ? <span className="msg-online-dot" aria-label="Online" /> : null}
        </span>
        <span className="msg-conv-body">
          <span className="msg-conv-top">
            <span className="msg-conv-name">
              {participant.displayName}
              {participant.isVerified ? (
                <BadgeCheck size={15} className="verified-badge" aria-label="Verified member" />
              ) : null}
            </span>
            <span className="msg-conv-time">
              {formatConversationTime(conversation.lastMessageAt ?? conversation.createdAt)}
            </span>
          </span>
          <span className="msg-conv-bottom">
            <span className="msg-conv-preview">
              {conversation.lastMessagePreview ?? 'No messages yet.'}
            </span>
            <span className="msg-conv-flags">
              {conversation.isFavourite ? (
                <Star size={14} className="msg-flag-star" aria-label="Favourite" fill="currentColor" />
              ) : null}
              {conversation.isArchived ? (
                <Archive size={14} className="msg-muted-icon" aria-label="Archived" />
              ) : null}
              {conversation.unreadCount > 0 ? (
                <span
                  className="msg-unread-badge"
                  aria-label={`${conversation.unreadCount} unread messages`}
                >
                  {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                </span>
              ) : null}
            </span>
          </span>
        </span>
      </Link>

      <button
        type="button"
        className="msg-conv-menu-btn"
        aria-label={`More options for ${participant.displayName}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={(event) => {
          event.stopPropagation();
          setMenuOpen((current) => !current);
        }}
      >
        <MoreVertical size={17} aria-hidden="true" />
      </button>

      {menuOpen ? (
        <div className="msg-conv-menu" role="menu">
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() =>
              void run(() => favouriteConversation(conversation.id, !conversation.isFavourite))
            }
          >
            <Star size={15} aria-hidden="true" fill={conversation.isFavourite ? 'currentColor' : 'none'} />
            {conversation.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() =>
              void run(() => archiveConversation(conversation.id, !conversation.isArchived))
            }
          >
            <Archive size={15} aria-hidden="true" />
            {conversation.isArchived ? 'Unarchive conversation' : 'Archive conversation'}
          </button>
          {conversation.unreadCount > 0 ? (
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void run(() => markConversationRead(conversation.id))}
            >
              <Check size={15} aria-hidden="true" />
              Mark as read
            </button>
          ) : null}
          <Link
            to={`/people/${participant.userId}`}
            role="menuitem"
            className="msg-conv-menu-link"
            onClick={() => setMenuOpen(false)}
          >
            <UserRound size={15} aria-hidden="true" />
            View profile
          </Link>
        </div>
      ) : null}
    </li>
  );
}
