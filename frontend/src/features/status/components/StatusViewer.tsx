import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  MessageCircle,
  Pause,
  Play,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatConversationTime, formatMessageTime } from '../../messaging/utils/format';
import { ApiError } from '../../../services/api';
import * as statusService from '../services/statusService';
import {
  STATUS_REACTION_EMOJI,
  type StatusItem,
  type StatusReactionView,
} from '../types';
import {
  alignClass,
  buildViewerQueue,
  clampPercent,
  fontStyleClass,
  textBackgroundClass,
  textColorClass,
  type ViewerEntry,
} from '../utils/statusUtils';

const TEXT_DURATION_MS = 7_000;
const PHOTO_DURATION_MS = 8_000;
const MAX_MEDIA_AUTO_RETRIES = 2;

type ViewerMediaErrorCode =
  | 'MEDIA_NOT_FOUND'
  | 'ACCESS_DENIED'
  | 'NOT_FOUND'
  | 'AUTH_EXPIRED'
  | 'NETWORK'
  | 'STORAGE_UNAVAILABLE'
  | 'SIGN_FAILED'
  | 'LOAD_FAILED';

interface ViewerMediaState {
  statusId: string | null;
  url: string | null;
  loading: boolean;
  error: ViewerMediaErrorCode | null;
}

function mediaErrorFromApi(caught: unknown): ViewerMediaErrorCode {
  if (caught instanceof ApiError) {
    if (caught.code === 'STATUS_MEDIA_NOT_FOUND') return 'MEDIA_NOT_FOUND';
    if (caught.code === 'STATUS_MEDIA_ACCESS_DENIED') return 'ACCESS_DENIED';
    if (caught.code === 'STATUS_MEDIA_STORAGE_UNAVAILABLE') return 'STORAGE_UNAVAILABLE';
    if (caught.code === 'STATUS_MEDIA_LINK_FAILED') return 'SIGN_FAILED';
    if (caught.code === 'STATUS_NOT_FOUND' || caught.code === 'STATUS_EXPIRED') return 'NOT_FOUND';
    if (caught.status === 401 || caught.code === 'AUTH_SESSION_INVALID') return 'AUTH_EXPIRED';
    if (caught.code === 'NETWORK_ERROR' || caught.code === 'TIMEOUT') return 'NETWORK';
    if (caught.status === 503) return 'STORAGE_UNAVAILABLE';
  }
  return 'SIGN_FAILED';
}

function MediaProblem({
  kind,
  code,
  onRetry,
}: {
  kind: 'photo' | 'video';
  code: ViewerMediaErrorCode;
  onRetry: () => void;
}) {
  const noun = kind === 'video' ? 'video' : 'photo';
  const text: Record<ViewerMediaErrorCode, { title: string; detail: string }> = {
    MEDIA_NOT_FOUND: {
      title: `This ${noun} is missing from storage.`,
      detail: `The status exists, but its ${noun} file could not be found. Ask the publisher to upload it again.`,
    },
    ACCESS_DENIED: {
      title: `You cannot view this ${noun}.`,
      detail: 'Your account does not have access to this status media.',
    },
    NOT_FOUND: {
      title: 'This status is no longer available.',
      detail: 'It may have expired or been removed.',
    },
    AUTH_EXPIRED: {
      title: 'Your session has ended.',
      detail: `Log in again to view this ${noun}.`,
    },
    NETWORK: {
      title: 'Cannot reach file storage.',
      detail: 'Check your connection and try again.',
    },
    STORAGE_UNAVAILABLE: {
      title: 'File storage is not available right now.',
      detail: 'Try again in a moment.',
    },
    SIGN_FAILED: {
      title: 'A secure viewing link could not be created.',
      detail: `Try again to create a new link for this ${noun}.`,
    },
    LOAD_FAILED: {
      title: `This ${noun} could not be loaded.`,
      detail: 'A new secure viewing link was created, but the file still did not load. Try again.',
    },
  };
  const retryable =
    code !== 'MEDIA_NOT_FOUND' &&
    code !== 'ACCESS_DENIED' &&
    code !== 'NOT_FOUND' &&
    code !== 'AUTH_EXPIRED';
  return (
    <div className="st-viewer-unavailable" role="alert">
      <p>{text[code].title}</p>
      <span>{text[code].detail}</span>
      {retryable ? (
        <button type="button" className="st-viewer-retry-btn" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

interface Props {
  groups: Parameters<typeof buildViewerQueue>[0];
  startOwnerId?: string | null;
  preferUnseen?: boolean;
  startStatusId?: string | null;
  /** Pauses timers and keyboard shortcuts while another dialog is open above the viewer. */
  suspended?: boolean;
  onClose: () => void;
  onViewed: (statusId: string) => Promise<void>;
  onReactionsUpdated: (statusId: string, reactions: StatusReactionView[]) => void;
  onDelete: (statusId: string) => Promise<void>;
  onOpenViewers: (statusId: string) => void;
  onOpenConversation: (conversationId: string) => void;
}

export default function StatusViewer({
  groups,
  startOwnerId,
  preferUnseen = true,
  startStatusId,
  suspended = false,
  onClose,
  onViewed,
  onReactionsUpdated,
  onDelete,
  onOpenViewers,
  onOpenConversation,
}: Props) {
  const queue = useMemo(
    () => buildViewerQueue(groups, startOwnerId, preferUnseen),
    [groups, startOwnerId, preferUnseen],
  );
  const entries = queue.entries;
  const initialIndex = useMemo(() => {
    if (startStatusId) {
      const found = entries.findIndex((entry) => entry.item.id === startStatusId);
      if (found >= 0) return found;
    }
    return queue.startIndex;
  }, [entries, queue.startIndex, startStatusId]);

  const [activeId, setActiveId] = useState<string | null>(
    entries[initialIndex]?.item.id ?? null,
  );
  const [paused, setPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [videoProgress, setVideoProgress] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replyConversationId, setReplyConversationId] = useState<string | null>(null);
  const [reacting, setReacting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [media, setMedia] = useState<ViewerMediaState>({
    statusId: null,
    url: null,
    loading: false,
    error: null,
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaSeqRef = useRef(0);
  const mediaRetryRef = useRef(0);
  const mediaAbortRef = useRef<AbortController | null>(null);
  const activeStatusRef = useRef<StatusItem | undefined>(undefined);
  const touchStartX = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const viewedRequested = useRef<Set<string>>(new Set());
  const foundIndex = activeId ? entries.findIndex((entry) => entry.item.id === activeId) : -1;
  const index = foundIndex >= 0 ? foundIndex : 0;
  const activeEntry: ViewerEntry | undefined = entries[index];
  const status = activeEntry?.item;
  const owner = activeEntry?.owner;
  const statusId = status?.id;
  activeStatusRef.current = status;

  // Ask the server for a fresh signed URL whenever a media status opens.
  // An old signed URL can expire, but the permanent storage reference stays.
  const loadFreshMedia = useCallback(async (item: StatusItem) => {
    const seq = ++mediaSeqRef.current;
    mediaAbortRef.current?.abort();
    const controller = new AbortController();
    mediaAbortRef.current = controller;
    setMedia((current) => ({
      statusId: item.id,
      url: (current.statusId === item.id ? current.url : null) ?? item.mediaUrl ?? null,
      loading: true,
      error: null,
    }));
    try {
      const fresh = await statusService.getStatusMedia(item.id, controller.signal);
      if (seq !== mediaSeqRef.current) return;
      setMedia({ statusId: item.id, url: fresh.mediaUrl, loading: false, error: null });
    } catch (caught) {
      if (controller.signal.aborted || seq !== mediaSeqRef.current) return;
      setMedia((current) => {
        const existing = current.statusId === item.id ? current.url : null;
        const url = existing ?? item.mediaUrl ?? null;
        if (url) return { statusId: item.id, url, loading: false, error: null };
        return {
          statusId: item.id,
          url: null,
          loading: false,
          error: mediaErrorFromApi(caught),
        };
      });
    }
  }, []);

  const retryMedia = useCallback(() => {
    const current = activeStatusRef.current;
    if (!current || current.statusType === 'TEXT') return;
    mediaRetryRef.current = 0;
    void loadFreshMedia(current);
  }, [loadFreshMedia]);

  const handleMediaLoaded = useCallback((statusItemId: string) => {
    setMedia((previous) =>
      previous.statusId === statusItemId && previous.error === null
        ? { ...previous, loading: false }
        : previous,
    );
  }, []);

  const handleMediaFailure = useCallback(
    (statusItemId: string) => {
      const current = activeStatusRef.current;
      if (!current || current.id !== statusItemId || current.statusType === 'TEXT') return;
      if (mediaRetryRef.current < MAX_MEDIA_AUTO_RETRIES) {
        mediaRetryRef.current += 1;
        void loadFreshMedia(current);
        return;
      }
      setMedia((previous) =>
        previous.statusId === current.id
          ? { ...previous, loading: false, url: null, error: 'LOAD_FAILED' }
          : previous,
      );
    },
    [loadFreshMedia],
  );

  const ownerEntries = useMemo(
    () => (owner ? entries.filter((entry) => entry.owner.userId === owner.userId) : []),
    [entries, owner],
  );
  const ownerIndex = statusId
    ? ownerEntries.findIndex((entry) => entry.item.id === statusId)
    : -1;

  const goNext = useCallback(() => {
    const current = activeId
      ? entries.findIndex((entry) => entry.item.id === activeId)
      : -1;
    if (current < 0) return;
    const next = entries[current + 1];
    if (next) setActiveId(next.item.id);
    else onClose();
  }, [activeId, entries, onClose]);

  const goPrev = useCallback(() => {
    const current = activeId
      ? entries.findIndex((entry) => entry.item.id === activeId)
      : -1;
    if (current > 0) {
      const previous = entries[current - 1];
      if (previous) setActiveId(previous.item.id);
    }
  }, [activeId, entries]);

  // If the current status disappears, stay at a valid status instead of
  // jumping because another member posted at the same time.
  useEffect(() => {
    if (entries.length === 0) return;
    if (activeId && entries.some((entry) => entry.item.id === activeId)) return;
    const fallback = entries[Math.min(initialIndex, entries.length - 1)];
    if (fallback) setActiveId(fallback.item.id);
  }, [activeId, entries, initialIndex]);

  // Reset and refresh media when the active status changes. This clears the
  // previous media at once so one status never shows another member's file.
  useEffect(() => {
    mediaRetryRef.current = 0;
    const current = activeStatusRef.current;
    if (!statusId || !current || current.statusType === 'TEXT') {
      mediaSeqRef.current += 1;
      mediaAbortRef.current?.abort();
      setMedia({ statusId: statusId ?? null, url: null, loading: false, error: null });
      return;
    }
    void loadFreshMedia(current);
    return () => {
      mediaAbortRef.current?.abort();
    };
  }, [loadFreshMedia, statusId]);

  // Reset per-status state.
  useEffect(() => {
    if (!statusId) return;
    elapsedRef.current = 0;
    setElapsedMs(0);
    setVideoProgress(0);
    setPaused(false);
    setReplyText('');
    setReplyError(null);
    setReplyConversationId(null);
    setActionError(null);
    setConfirmDelete(false);
    setReacting(false);
  }, [statusId]);

  // Record each viewed status once.
  useEffect(() => {
    if (!status || !statusId) return;
    if (status.isMine || status.isViewed) return;
    if (viewedRequested.current.has(statusId)) return;
    viewedRequested.current.add(statusId);
    onViewed(statusId).catch(() => {
      viewedRequested.current.delete(statusId);
    });
  }, [onViewed, status, statusId]);

  // Text and photo statuses advance after a short reading period. The progress
  // interval only updates the bar. A separate timer advances once.
  useEffect(() => {
    if (!status || paused || suspended || status.statusType === 'VIDEO') return;
    const duration = status.statusType === 'TEXT' ? TEXT_DURATION_MS : PHOTO_DURATION_MS;
    const interval = window.setInterval(() => {
      setElapsedMs((current) => {
        const next = Math.min(duration, current + 50);
        elapsedRef.current = next;
        return next;
      });
    }, 50);
    return () => window.clearInterval(interval);
  }, [paused, status, statusId, suspended]);

  useEffect(() => {
    if (!status || paused || suspended || status.statusType === 'VIDEO') return;
    const duration = status.statusType === 'TEXT' ? TEXT_DURATION_MS : PHOTO_DURATION_MS;
    const remaining = Math.max(0, duration - elapsedRef.current);
    const timer = window.setTimeout(goNext, remaining);
    return () => window.clearTimeout(timer);
  }, [goNext, paused, status, statusId, suspended]);

  // Control video playback from the pause button and reset when it changes.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || status?.statusType !== 'VIDEO') return;
    if (paused || suspended) {
      video.pause();
      return;
    }
    video.play().catch(() => {
      // If the browser blocks autoplay, show the play control instead.
      setPaused(true);
    });
  }, [media.statusId, media.url, paused, statusId, status?.statusType, suspended]);

  // Keyboard navigation.
  useEffect(() => {
    if (suspended) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable === true;
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (typing) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        setPaused((current) => !current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, onClose, suspended]);

  // Lock page scroll while the full-screen viewer is open.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  if (!status || !owner) {
    return (
      <div className="st-viewer" role="dialog" aria-modal="true" aria-label="Status viewer">
        <div className="st-viewer-empty">
          <p>No status updates are available.</p>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    );
  }

  const duration = status.statusType === 'TEXT' ? TEXT_DURATION_MS : PHOTO_DURATION_MS;
  const currentPercent =
    status.statusType === 'VIDEO' ? videoProgress : clampPercent((elapsedMs / duration) * 100);
  const isOwn = status.isMine;
  const hasNext = index < entries.length - 1;
  const hasPrev = index > 0;
  const mediaForStatus = media.statusId === status.id ? media : null;
  const mediaUrl =
    status.statusType === 'TEXT'
      ? null
      : (mediaForStatus?.url ?? status.mediaUrl ?? null);
  const mediaLoading =
    status.statusType === 'TEXT' ? false : (mediaForStatus?.loading ?? true);
  const mediaError = mediaForStatus?.error ?? null;

  async function react(emoji: string) {
    if (!status || reacting || isOwn) return;
    setReacting(true);
    setActionError(null);
    try {
      const result = await statusService.toggleStatusReaction(status.id, emoji);
      onReactionsUpdated(status.id, result.reactions);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'The reaction could not be saved.');
    } finally {
      setReacting(false);
    }
  }

  async function sendReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!status || replying || isOwn) return;
    const content = replyText.trim();
    if (!content) return;
    setReplying(true);
    setReplyError(null);
    setReplyConversationId(null);
    try {
      const result = await statusService.replyToStatus(status.id, content);
      setReplyConversationId(result.conversationId);
      setReplyText('');
    } catch (caught) {
      setReplyError(caught instanceof Error ? caught.message : 'The reply could not be sent.');
    } finally {
      setReplying(false);
    }
  }

  async function removeStatus() {
    if (!status || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await onDelete(status.id);
      onClose();
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'The status could not be removed.');
      setDeleting(false);
    }
  }

  return (
    <div
      className="st-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`Status from ${owner.displayName}`}
      onTouchStart={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest('input, textarea, button, video')) return;
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        if (touchStartX.current === null) return;
        const endX = event.changedTouches[0]?.clientX ?? touchStartX.current;
        const delta = endX - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(delta) < 55) return;
        if (delta < 0) goNext();
        else goPrev();
      }}
    >
      <div className="st-viewer-shell">
        <header className="st-viewer-head">
          <div className="st-viewer-progress" aria-label="Status progress">
            {ownerEntries.map((entry, entryIndex) => {
              const width =
                entryIndex < ownerIndex ? 100 : entryIndex === ownerIndex ? currentPercent : 0;
              return (
                <span key={entry.item.id} className="st-viewer-progress-track">
                  <span
                    className="st-viewer-progress-fill"
                    style={{ width: `${clampPercent(width)}%` }}
                  />
                </span>
              );
            })}
          </div>
          <div className="st-viewer-bar">
            <div className="st-viewer-owner">
              <ProfileAvatar url={owner.avatarUrl} name={owner.displayName} size="sm" />
              <div className="st-viewer-owner-info">
                <strong>{owner.displayName}</strong>
                <span>
                  {owner.username ? `@${owner.username} · ` : ''}
                  {formatConversationTime(status.createdAt)} at {formatMessageTime(status.createdAt)}
                </span>
              </div>
            </div>
            <div className="st-viewer-bar-actions">
              <button
                type="button"
                className="st-viewer-icon-btn"
                aria-label={paused ? 'Resume automatic progression' : 'Pause automatic progression'}
                title={paused ? 'Resume' : 'Pause'}
                onClick={() => setPaused((current) => !current)}
              >
                {paused ? <Play size={19} aria-hidden="true" /> : <Pause size={19} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="st-viewer-icon-btn"
                aria-label="Close status viewer"
                title="Close"
                onClick={onClose}
              >
                <X size={21} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <div className="st-viewer-stage">
          <button
            type="button"
            className="st-viewer-nav st-viewer-nav-prev"
            aria-label="Previous status"
            onClick={goPrev}
            disabled={!hasPrev}
          >
            <ChevronLeft size={26} aria-hidden="true" />
          </button>

          <div className="st-viewer-content">
            {status.statusType === 'TEXT' ? (
              <div
                className={`st-viewer-text ${textBackgroundClass(status.backgroundStyle)} ${textColorClass(status.textStyle.textColor)} ${fontStyleClass(status.textStyle.fontStyle)} ${alignClass(status.textStyle.textAlign)}`}
              >
                <p>{status.content}</p>
                <span className="st-viewer-watermark">Diaspora KE · Status</span>
              </div>
            ) : status.statusType === 'PHOTO' ? (
              mediaError ? (
                <MediaProblem kind="photo" code={mediaError} onRetry={retryMedia} />
              ) : mediaUrl ? (
                <figure className="st-viewer-figure" key={status.id}>
                  <img
                    key={mediaUrl}
                    className="st-viewer-photo"
                    src={mediaUrl}
                    alt={status.caption || `Photo status from ${owner.displayName}`}
                    draggable={false}
                    onLoad={() => handleMediaLoaded(status.id)}
                    onError={() => handleMediaFailure(status.id)}
                  />
                  {mediaLoading ? (
                    <span className="st-viewer-media-loading" role="status" aria-live="polite">
                      <span className="spinner" aria-hidden="true" />
                      Refreshing photo…
                    </span>
                  ) : null}
                  {status.caption ? (
                    <figcaption className="st-viewer-caption">{status.caption}</figcaption>
                  ) : null}
                </figure>
              ) : (
                <div className="st-viewer-media-pending" role="status" aria-live="polite">
                  <span className="spinner" aria-hidden="true" />
                  Loading photo…
                </div>
              )
            ) : mediaError ? (
              <MediaProblem kind="video" code={mediaError} onRetry={retryMedia} />
            ) : mediaUrl ? (
              <figure className="st-viewer-figure st-viewer-figure-video" key={status.id}>
                <video
                  key={mediaUrl}
                  ref={videoRef}
                  className="st-viewer-video"
                  src={mediaUrl}
                  playsInline
                  controls
                  preload="metadata"
                  onLoadedData={() => handleMediaLoaded(status.id)}
                  onCanPlay={() => handleMediaLoaded(status.id)}
                  onPlaying={() => handleMediaLoaded(status.id)}
                  onWaiting={() =>
                    setMedia((previous) =>
                      previous.statusId === status.id
                        ? { ...previous, loading: true }
                        : previous,
                    )
                  }
                  onError={() => handleMediaFailure(status.id)}
                  onTimeUpdate={(event) => {
                    const video = event.currentTarget;
                    if (video.duration > 0) {
                      setVideoProgress(clampPercent((video.currentTime / video.duration) * 100));
                    }
                  }}
                  onEnded={goNext}
                  onPause={() => setPaused(true)}
                  onPlay={() => setPaused(false)}
                />
                {mediaLoading ? (
                  <span className="st-viewer-media-loading" role="status" aria-live="polite">
                    <span className="spinner" aria-hidden="true" />
                    Loading video…
                  </span>
                ) : null}
                {status.caption ? (
                  <figcaption className="st-viewer-caption">{status.caption}</figcaption>
                ) : null}
              </figure>
            ) : (
              <div className="st-viewer-media-pending" role="status" aria-live="polite">
                <span className="spinner" aria-hidden="true" />
                Loading video…
              </div>
            )}
          </div>

          <button
            type="button"
            className="st-viewer-nav st-viewer-nav-next"
            aria-label="Next status"
            onClick={goNext}
            disabled={!hasNext}
          >
            <ChevronRight size={26} aria-hidden="true" />
          </button>
        </div>

        <footer className="st-viewer-foot">
          {actionError ? (
            <p className="st-viewer-error" role="alert">
              {actionError}
            </p>
          ) : null}

          <div className="st-viewer-reactions" aria-label="Status reactions">
            {status.reactions.length > 0 ? (
              <div className="st-viewer-reaction-summary">
                {status.reactions.map((reaction) => (
                  <button
                    key={reaction.reactionType}
                    type="button"
                    className={`st-reaction-chip${reaction.mine ? ' is-mine' : ''}`}
                    disabled={isOwn || reacting}
                    onClick={() => void react(reaction.reactionType)}
                    aria-label={`${reaction.reactionType} ${reaction.count}${
                      reaction.mine ? ', remove your reaction' : ''
                    }`}
                    title={isOwn ? undefined : reaction.mine ? 'Remove your reaction' : 'Add this reaction'}
                  >
                    <span>{reaction.reactionType}</span>
                    <strong>{reaction.count}</strong>
                  </button>
                ))}
              </div>
            ) : (
              <span className="st-viewer-reaction-hint">
                {isOwn ? 'Reactions from viewers appear here.' : 'React to this status'}
              </span>
            )}
            {!isOwn ? (
              <div className="st-viewer-reaction-picker">
                {STATUS_REACTION_EMOJI.map((emoji) => {
                  const mine = status.reactions.some(
                    (reaction) => reaction.reactionType === emoji && reaction.mine,
                  );
                  return (
                    <button
                      key={emoji}
                      type="button"
                      className={`st-reaction-btn${mine ? ' is-mine' : ''}`}
                      aria-label={`React with ${emoji}`}
                      aria-pressed={mine}
                      disabled={reacting}
                      onClick={() => void react(emoji)}
                    >
                      {emoji}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {isOwn ? (
            <div className="st-viewer-owner-actions">
              <button
                type="button"
                className="st-viewer-action-btn"
                onClick={() => onOpenViewers(status.id)}
              >
                <Eye size={17} aria-hidden="true" />
                View viewers{status.viewerCount !== null ? ` (${status.viewerCount})` : ''}
              </button>
              {confirmDelete ? (
                <div className="st-viewer-delete-confirm" role="group" aria-label="Confirm delete">
                  <span>Remove this status?</span>
                  <button
                    type="button"
                    className="st-viewer-danger-btn"
                    disabled={deleting}
                    onClick={() => void removeStatus()}
                  >
                    {deleting ? 'Removing…' : 'Remove'}
                  </button>
                  <button
                    type="button"
                    className="st-viewer-action-btn"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="st-viewer-action-btn st-viewer-delete-btn"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={17} aria-hidden="true" />
                  Delete status
                </button>
              )}
            </div>
          ) : replyConversationId ? (
            <div className="st-viewer-reply-sent" role="status">
              <MessageCircle size={17} aria-hidden="true" />
              <span>Your private reply was sent in Messages.</span>
              <button
                type="button"
                className="st-viewer-open-chat"
                onClick={() => onOpenConversation(replyConversationId)}
              >
                Open conversation
              </button>
            </div>
          ) : (
            <form className="st-viewer-reply" onSubmit={(event) => void sendReply(event)}>
              <label className="sr-only" htmlFor="st-reply-input">
                Reply privately to {owner.displayName}
              </label>
              <input
                id="st-reply-input"
                type="text"
                value={replyText}
                maxLength={4000}
                disabled={replying}
                placeholder={`Reply privately to ${owner.displayName}`}
                onChange={(event) => {
                  setReplyText(event.target.value);
                  setReplyError(null);
                }}
              />
              <button
                type="submit"
                className="st-viewer-send-btn"
                aria-label="Send private reply"
                disabled={replying || !replyText.trim()}
              >
                <Send size={18} aria-hidden="true" />
                <span className="sr-only">{replying ? 'Sending reply…' : 'Send reply'}</span>
              </button>
              {replyError ? (
                <p className="st-viewer-reply-error" role="alert">
                  {replyError}
                </p>
              ) : null}
            </form>
          )}
        </footer>
      </div>
    </div>
  );
}
