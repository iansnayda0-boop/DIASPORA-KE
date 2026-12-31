import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, Search, X } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { useMessaging } from '../context/MessagingContext';
import * as messagingService from '../services/messagingService';
import type { VerifiedMemberDiscovery } from '../types';

export default function NewConversationDialog() {
  const { newConversationOpen, closeNewConversation } = useMessaging();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [members, setMembers] = useState<VerifiedMemberDiscovery[]>([]);
  const [loading, setLoading] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!newConversationOpen) return;
    setSearch('');
    setMembers([]);
    setError(null);
    setStartingId(null);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => inputRef.current?.focus(), 30);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeNewConversation();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [closeNewConversation, newConversationOpen]);

  useEffect(() => {
    if (!newConversationOpen) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      messagingService
        .discoverVerifiedMembers(
          search.trim() || undefined,
          undefined,
          undefined,
          undefined,
          20,
          1,
          controller.signal,
        )
        .then((result) => {
          if (!controller.signal.aborted) setMembers(result.items);
        })
        .catch((caught: unknown) => {
          if (!controller.signal.aborted) {
            setError(caught instanceof Error ? caught.message : 'Verified members could not load.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, search.trim() ? 280 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [newConversationOpen, search]);

  if (!newConversationOpen) return null;

  async function start(member: VerifiedMemberDiscovery) {
    if (startingId) return;
    setStartingId(member.userId);
    setError(null);
    try {
      const conversation = await messagingService.startConversation(member.userId);
      window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
      closeNewConversation();
      navigate(`/messages/${conversation.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The conversation could not be started.');
    } finally {
      setStartingId(null);
    }
  }

  return (
    <div
      className="phase6-backdrop msg-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeNewConversation();
      }}
    >
      <div
        className="phase6-modal msg-newchat-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Start a new conversation"
        tabIndex={-1}
        ref={panelRef}
      >
        <header className="phase6-modal-head msg-newchat-head">
          <div>
            <h2>New conversation</h2>
            <p className="msg-muted">Choose a verified member to start chatting.</p>
          </div>
          <button
            type="button"
            className="msg-icon-btn"
            onClick={closeNewConversation}
            aria-label="Close new conversation"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="msg-newchat-search">
          <Search size={17} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            placeholder="Search members by name or username"
            aria-label="Search members"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="phase6-modal-body msg-newchat-body">
          {error && <Alert variant="error">{error}</Alert>}
          {loading ? (
            <div className="msg-member-list" aria-hidden="true">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="msg-member-skeleton" />
              ))}
            </div>
          ) : members.length === 0 ? (
            <div className="msg-inline-empty">
              <p>No verified members found.</p>
              <p className="msg-muted">Try a different name or username.</p>
            </div>
          ) : (
            <ul className="msg-member-list">
              {members.map((member) => (
                <li key={member.userId}>
                  <button
                    type="button"
                    className="msg-member-row"
                    onClick={() => void start(member)}
                    disabled={Boolean(startingId)}
                  >
                    <ProfileAvatar url={member.avatarUrl} name={member.displayName} size="md" />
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
                      {member.occupation ? (
                        <span className="msg-muted">{member.occupation}</span>
                      ) : null}
                      {member.city || member.country ? (
                        <span className="msg-muted">
                          {[member.city, member.country].filter(Boolean).join(', ')}
                        </span>
                      ) : null}
                    </span>
                    <BadgeCheck size={17} className="verified-badge" aria-label="Verified member" />
                    {startingId === member.userId ? (
                      <span className="msg-muted">Opening…</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
