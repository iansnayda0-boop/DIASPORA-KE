import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Compass,
  MessageSquare,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { useMessaging } from '../context/MessagingContext';
import * as messagingService from '../services/messagingService';
import type { VerifiedMemberDiscovery } from '../types';
import ConversationItem from './ConversationItem';

type ConversationFilter = 'all' | 'unread' | 'favourites' | 'groups';

const FILTERS: { key: ConversationFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'favourites', label: 'Favourites' },
  { key: 'groups', label: 'Groups' },
];

function notificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

export default function ConversationSidebar() {
  const {
    conversations,
    loading,
    loadingMore,
    hasMore,
    error,
    setError,
    realtimeUnavailable,
    loadMore,
    refresh,
    openNewConversation,
  } = useMessaging();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const activeId = /^\/messages\/([^/]+)$/.exec(pathname)?.[1];

  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState<ConversationFilter>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [members, setMembers] = useState<VerifiedMemberDiscovery[]>([]);
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [notificationState, setNotificationState] = useState(notificationPermission);
  const menuRef = useRef<HTMLDivElement>(null);

  const needle = term.trim();

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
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

  useEffect(() => {
    if (needle.length < 2) {
      setMembers([]);
      setMemberLoading(false);
      setMemberError(null);
      return;
    }
    const controller = new AbortController();
    setMemberLoading(true);
    setMemberError(null);
    const timer = window.setTimeout(() => {
      messagingService
        .discoverVerifiedMembers(needle, undefined, undefined, undefined, 8, 1, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setMembers(result.items);
        })
        .catch((caught: unknown) => {
          if (!controller.signal.aborted) {
            setMemberError(caught instanceof Error ? caught.message : 'Member search failed.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setMemberLoading(false);
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [needle]);

  const filtered = useMemo(() => {
    const lower = needle.toLowerCase();
    return conversations.filter((conversation) => {
      if (filter === 'unread' && conversation.unreadCount <= 0) return false;
      if (filter === 'favourites' && !conversation.isFavourite) return false;
      if (filter === 'groups') return false;
      if (!lower) return true;
      return (
        conversation.participant.displayName.toLowerCase().includes(lower) ||
        (conversation.participant.username ?? '').toLowerCase().includes(lower) ||
        (conversation.lastMessagePreview ?? '').toLowerCase().includes(lower)
      );
    });
  }, [conversations, filter, needle]);

  async function startWithMember(member: VerifiedMemberDiscovery) {
    if (startingId) return;
    setStartingId(member.userId);
    setError(null);
    try {
      const conversation = await messagingService.startConversation(member.userId);
      window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
      setTerm('');
      navigate(`/messages/${conversation.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The conversation could not be started.');
    } finally {
      setStartingId(null);
    }
  }

  async function enableBrowserNotifications() {
    if (typeof Notification === 'undefined') return;
    try {
      const permission = await Notification.requestPermission();
      setNotificationState(permission);
    } catch {
      setNotificationState(notificationPermission());
    }
    setMenuOpen(false);
  }

  const hasConversations = conversations.length > 0;

  return (
    <aside className="msg-sidebar" aria-label="Conversations">
      <header className="msg-sidebar-head">
        <div className="msg-sidebar-title">
          <span className="msg-sidebar-eyebrow">Diaspora KE</span>
          <h1>Messages</h1>
        </div>
        <div className="msg-sidebar-head-actions" ref={menuRef}>
          <button
            type="button"
            className="msg-icon-btn msg-icon-btn-primary"
            onClick={openNewConversation}
            aria-label="New message"
            title="New message"
          >
            <Plus size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="msg-icon-btn"
            aria-label="More messaging options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((current) => !current)}
          >
            <MoreVertical size={19} aria-hidden="true" />
          </button>
          {menuOpen ? (
            <div className="msg-dropdown" role="menu">
              <Link to="/settings/messaging" role="menuitem" onClick={() => setMenuOpen(false)}>
                <Settings size={16} aria-hidden="true" />
                Messaging settings
              </Link>
              <Link to="/messages/discover" role="menuitem" onClick={() => setMenuOpen(false)}>
                <Compass size={16} aria-hidden="true" />
                Find members
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void refresh();
                }}
              >
                <RefreshCw size={16} aria-hidden="true" />
                Refresh conversations
              </button>
              {notificationState === 'default' ? (
                <button type="button" role="menuitem" onClick={() => void enableBrowserNotifications()}>
                  <Bell size={16} aria-hidden="true" />
                  Enable browser notifications
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <div className="msg-sidebar-search">
        <Search size={17} aria-hidden="true" />
        <input
          type="search"
          placeholder="Search or start a new conversation"
          aria-label="Search conversations or members"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
        />
        {term ? (
          <button
            type="button"
            className="msg-search-clear"
            aria-label="Clear search"
            onClick={() => setTerm('')}
          >
            <X size={15} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="msg-filters" role="tablist" aria-label="Conversation filters">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={filter === item.key}
            className={`msg-filter-btn${filter === item.key ? ' is-active' : ''}`}
            onClick={() => setFilter(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="msg-sidebar-notices">
        {error ? <Alert variant="error">{error}</Alert> : null}
        {realtimeUnavailable ? (
          <Alert variant="info">
            Live updates are unavailable. Conversations refresh every few seconds.
          </Alert>
        ) : null}
      </div>

      <div className="msg-conv-scroll">
        {loading ? (
          <div className="msg-conv-skeletons" aria-hidden="true">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="msg-conv-skeleton" />
            ))}
          </div>
        ) : filter === 'groups' ? (
          <div className="msg-list-empty">
            <h2>Group conversations are not available yet</h2>
            <p>Diaspora KE supports private one-to-one conversations only.</p>
          </div>
        ) : filtered.length === 0 ? (
          needle ? (
            <div className="msg-list-empty msg-list-empty-compact">
              <p>No conversations match “{needle}”.</p>
              {memberLoading ? null : <p className="msg-muted">Search results for members appear below.</p>}
            </div>
          ) : !hasConversations && filter === 'all' ? (
            <div className="msg-list-empty">
              <MessageSquare size={30} aria-hidden="true" />
              <h2>You haven&apos;t started any conversations yet.</h2>
              <p>Find a verified member and send your first message.</p>
              <button type="button" className="btn btn-primary" onClick={openNewConversation}>
                Start a conversation
              </button>
            </div>
          ) : (
            <div className="msg-list-empty">
              <h2>
                {filter === 'unread'
                  ? 'No unread conversations'
                  : filter === 'favourites'
                    ? 'No favourite conversations yet'
                    : 'No conversations yet'}
              </h2>
              <p>
                {filter === 'unread'
                  ? 'You are all caught up.'
                  : filter === 'favourites'
                    ? 'Use the conversation menu to add a favourite.'
                    : 'Start a conversation with a verified member.'}
              </p>
            </div>
          )
        ) : (
          <ul className="msg-conv-list">
            {filtered.map((conversation) => (
              <ConversationItem
                key={conversation.id}
                conversation={conversation}
                active={conversation.id === activeId}
              />
            ))}
          </ul>
        )}

        {needle.length >= 2 ? (
          <section className="msg-member-section" aria-label="Member search results">
            <h2 className="msg-section-title">Verified members</h2>
            {memberError ? <Alert variant="error">{memberError}</Alert> : null}
            {memberLoading ? (
              <div className="msg-member-list" aria-hidden="true">
                {Array.from({ length: 2 }).map((_, index) => (
                  <div key={index} className="msg-member-skeleton" />
                ))}
              </div>
            ) : members.length === 0 ? (
              memberError ? null : (
                <p className="msg-muted msg-member-empty">No verified members found for “{needle}”.</p>
              )
            ) : (
              <ul className="msg-member-list">
                {members.map((member) => (
                  <li key={member.userId}>
                    <button
                      type="button"
                      className="msg-member-row"
                      onClick={() => void startWithMember(member)}
                      disabled={Boolean(startingId)}
                    >
                      <ProfileAvatar url={member.avatarUrl} name={member.displayName} size="sm" />
                      <span className="msg-member-info">
                        <span className="msg-member-name">
                          {member.displayName}
                          {member.isOnline ? (
                            <span className="msg-online-label">Online</span>
                          ) : null}
                        </span>
                        {member.username ? (
                          <span className="msg-muted">@{member.username}</span>
                        ) : null}
                      </span>
                      {startingId === member.userId ? (
                        <span className="msg-muted">Opening…</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {hasMore && !loading && !needle ? (
          <button
            type="button"
            className="btn btn-secondary msg-load-more"
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? 'Loading…' : 'Load more conversations'}
          </button>
        ) : null}
      </div>
    </aside>
  );
}
