import { useEffect, useRef, useState } from 'react';
import {
  CircleDot,
  FileVideo,
  Image as ImageIcon,
  MoreVertical,
  Plus,
  RefreshCw,
  Settings,
  Type,
} from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatConversationTime } from '../../messaging/utils/format';
import type { StatusComposerMode, StatusGroup, StatusItem } from '../types';
import { statusPreviewText } from '../utils/statusUtils';

interface Props {
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  myStatuses: StatusItem[];
  groups: StatusGroup[];
  loading: boolean;
  error: string | null;
  onOpenMyStatus: () => void;
  onOpenRecent: (ownerId: string) => void;
  onCreate: (mode: StatusComposerMode) => void;
  onOpenPrivacy: () => void;
  onRefresh: () => void;
}

const CREATE_OPTIONS: {
  mode: StatusComposerMode;
  label: string;
  hint: string;
  icon: typeof Type;
}[] = [
  { mode: 'text', label: 'Text status', hint: 'Share a thought or update', icon: Type },
  { mode: 'photo', label: 'Photo status', hint: 'Add a JPEG, PNG or WebP photo', icon: ImageIcon },
  { mode: 'video', label: 'Video status', hint: 'Add a short video up to 60 seconds', icon: FileVideo },
];

export default function StatusSidebar({
  displayName,
  username,
  avatarUrl,
  myStatuses,
  groups,
  loading,
  error,
  onOpenMyStatus,
  onOpenRecent,
  onCreate,
  onOpenPrivacy,
  onRefresh,
}: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const latest = myStatuses[0] ?? null;

  useEffect(() => {
    if (!createOpen && !moreOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (createOpen && !createRef.current?.contains(target)) setCreateOpen(false);
      if (moreOpen && !moreRef.current?.contains(target)) setMoreOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCreateOpen(false);
        setMoreOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [createOpen, moreOpen]);

  function chooseMode(mode: StatusComposerMode) {
    setCreateOpen(false);
    onCreate(mode);
  }

  const hasStatuses = myStatuses.length > 0;

  return (
    <aside className="status-sidebar" aria-label="Status updates">
      <header className="status-sidebar-head">
        <div className="status-sidebar-title">
          <span className="status-sidebar-eyebrow">Diaspora KE</span>
          <h1>Status</h1>
        </div>
        <div className="status-sidebar-actions">
          <div className="status-menu-wrap" ref={createRef}>
            <button
              type="button"
              className="msg-icon-btn msg-icon-btn-primary"
              aria-label="Create status"
              title="Create status"
              aria-haspopup="menu"
              aria-expanded={createOpen}
              onClick={() => {
                setMoreOpen(false);
                setCreateOpen((current) => !current);
              }}
            >
              <Plus size={20} aria-hidden="true" />
            </button>
            {createOpen ? (
              <div className="status-create-popover" role="menu" aria-label="Create status">
                <p className="status-popover-title">Create a status</p>
                {CREATE_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  return (
                    <button
                      key={option.mode}
                      type="button"
                      role="menuitem"
                      className="status-create-option"
                      onClick={() => chooseMode(option.mode)}
                    >
                      <span className={`status-create-icon status-create-icon-${option.mode}`}>
                        <Icon size={18} aria-hidden="true" />
                      </span>
                      <span>
                        <strong>{option.label}</strong>
                        <small>{option.hint}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="status-menu-wrap" ref={moreRef}>
            <button
              type="button"
              className="msg-icon-btn"
              aria-label="More status options"
              title="More status options"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => {
                setCreateOpen(false);
                setMoreOpen((current) => !current);
              }}
            >
              <MoreVertical size={19} aria-hidden="true" />
            </button>
            {moreOpen ? (
              <div className="msg-dropdown" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenPrivacy();
                  }}
                >
                  <Settings size={16} aria-hidden="true" />
                  Status privacy
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onRefresh();
                  }}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  Refresh statuses
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="status-sidebar-scroll">
        {error ? (
          <div className="status-sidebar-notice">
            <Alert variant="error">{error}</Alert>
            <button type="button" className="btn btn-secondary status-retry-btn" onClick={onRefresh}>
              <RefreshCw size={15} aria-hidden="true" />
              Try again
            </button>
          </div>
        ) : null}

        <section className="status-my-section" aria-labelledby="status-my-heading">
          <h2 id="status-my-heading" className="status-section-heading">
            My Status
          </h2>
          <div className="status-my-row">
            <button
              type="button"
              className="status-person-button"
              onClick={hasStatuses ? onOpenMyStatus : () => setCreateOpen(true)}
              aria-label={
                hasStatuses
                  ? `Open my status, ${myStatuses.length} ${myStatuses.length === 1 ? 'update' : 'updates'}`
                  : 'Add a status update'
              }
            >
              <span
                className={`status-ring${hasStatuses ? ' status-ring--mine' : ' status-ring--empty'}`}
              >
                <ProfileAvatar url={avatarUrl} name={displayName} size="md" />
              </span>
              <span className="status-person-info">
                <strong>My Status</strong>
                <span className="status-person-preview">
                  {latest ? statusPreviewText(latest) : 'Click to add status update'}
                </span>
                {latest ? (
                  <span className="status-person-time">
                    {formatConversationTime(latest.createdAt)}
                    {myStatuses.length > 1 ? ` · ${myStatuses.length} updates` : ''}
                  </span>
                ) : (
                  <span className="status-person-time">Updates expire after 24 hours.</span>
                )}
              </span>
            </button>
            <button
              type="button"
              className="status-add-badge"
              aria-label="Add another status"
              title="Add another status"
              onClick={() => {
                setMoreOpen(false);
                setCreateOpen((current) => !current);
              }}
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className="status-recent-section" aria-labelledby="status-recent-heading">
          <div className="status-recent-head">
            <h2 id="status-recent-heading" className="status-section-heading">
              Recent
            </h2>
            {groups.length > 0 ? (
              <span className="status-recent-count">
                {groups.length} {groups.length === 1 ? 'member' : 'members'}
              </span>
            ) : null}
          </div>

          {loading ? (
            <div className="status-recent-skeletons" aria-hidden="true">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="status-recent-skeleton" />
              ))}
            </div>
          ) : groups.length === 0 ? (
            <div className="status-recent-empty">
              <CircleDot size={28} aria-hidden="true" />
              <h3>No recent status updates</h3>
              <p>When members you can follow share a status, it appears here.</p>
              <button
                type="button"
                className="btn btn-primary status-empty-cta"
                onClick={() => setCreateOpen(true)}
              >
                <Plus size={17} aria-hidden="true" />
                Create a status
              </button>
            </div>
          ) : (
            <ul className="status-recent-list">
              {groups.map((group) => {
                const latestItem = group.items[group.items.length - 1];
                const updateCount = group.items.length;
                return (
                  <li key={group.owner.userId}>
                    <button
                      type="button"
                      className="status-person-button status-recent-row"
                      onClick={() => onOpenRecent(group.owner.userId)}
                      aria-label={`Open status from ${group.owner.displayName}, ${updateCount} ${
                        updateCount === 1 ? 'update' : 'updates'
                      }, ${group.hasUnseen ? 'new' : 'viewed'}`}
                    >
                      <span
                        className={`status-ring${group.hasUnseen ? ' status-ring--unseen' : ' status-ring--viewed'}`}
                      >
                        <ProfileAvatar
                          url={group.owner.avatarUrl}
                          name={group.owner.displayName}
                          size="md"
                        />
                      </span>
                      <span className="status-person-info">
                        <strong>{group.owner.displayName}</strong>
                        <span className="status-person-preview">
                          {latestItem ? statusPreviewText(latestItem) : 'Status update'}
                        </span>
                        <span className="status-person-time">
                          {latestItem ? formatConversationTime(latestItem.createdAt) : ''}
                          {updateCount > 1 ? ` · ${updateCount} updates` : ''}
                        </span>
                      </span>
                      {group.hasUnseen ? <span className="status-new-dot" aria-hidden="true" /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="status-sidebar-foot">
          <button type="button" className="status-privacy-link" onClick={onOpenPrivacy}>
            <Settings size={15} aria-hidden="true" />
            Who can see my status?
          </button>
          {username ? <span className="status-sidebar-username">@{username}</span> : null}
        </div>
      </div>

    </aside>
  );
}
