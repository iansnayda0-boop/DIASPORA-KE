import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import WorkspaceRail from '../../../components/WorkspaceRail';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../services/supabase';
import StatusComposer from '../components/StatusComposer';
import StatusPrivacyModal from '../components/StatusPrivacyModal';
import StatusSidebar from '../components/StatusSidebar';
import StatusViewer from '../components/StatusViewer';
import StatusViewersPanel from '../components/StatusViewersPanel';
import StatusWelcome from '../components/StatusWelcome';
import * as statusService from '../services/statusService';
import type {
  StatusComposerMode,
  StatusFeed,
  StatusGroup,
  StatusItem,
  StatusPrivacyView,
  StatusReactionView,
  StatusVisibility,
} from '../types';
import '../../../styles/messaging.css';
import '../../../styles/status.css';

const EMPTY_FEED: StatusFeed = { myStatuses: [], recent: [], unreadCount: 0 };

type ViewerTarget =
  | { kind: 'mine'; statusId: string }
  | { kind: 'recent'; ownerId: string };

function countUnread(groups: StatusGroup[]): number {
  return groups.filter((group) => group.hasUnseen).length;
}

function markItemViewed(feed: StatusFeed, statusId: string): StatusFeed {
  const recent = feed.recent.map((group) => {
    const items = group.items.map((item) =>
      item.id === statusId ? { ...item, isViewed: true } : item,
    );
    return { ...group, items, hasUnseen: items.some((item) => !item.isViewed) };
  });
  return { ...feed, recent, unreadCount: countUnread(recent) };
}

function setItemReactions(
  feed: StatusFeed,
  statusId: string,
  reactions: StatusReactionView[],
): StatusFeed {
  return {
    ...feed,
    myStatuses: feed.myStatuses.map((item) =>
      item.id === statusId ? { ...item, reactions } : item,
    ),
    recent: feed.recent.map((group) => ({
      ...group,
      items: group.items.map((item) =>
        item.id === statusId ? { ...item, reactions } : item,
      ),
    })),
  };
}

function pruneExpiredFeed(feed: StatusFeed, now = Date.now()): StatusFeed {
  const alive = (item: StatusItem) => new Date(item.expiresAt).getTime() > now;
  const myStatuses = feed.myStatuses.filter(alive);
  const recent = feed.recent
    .map((group) => {
      const items = group.items.filter(alive);
      const latest = items[items.length - 1];
      return {
        ...group,
        items,
        latestAt: latest?.createdAt ?? group.latestAt,
        hasUnseen: items.some((item) => !item.isViewed),
      };
    })
    .filter((group) => group.items.length > 0);
  return { myStatuses, recent, unreadCount: countUnread(recent) };
}

function notifyStatusChanged(): void {
  window.dispatchEvent(new CustomEvent('diaspora:status-updated'));
}

export default function StatusPage() {
  const { me, profile, user, emailVerified } = useAuth();
  const navigate = useNavigate();
  const displayName = profile?.fullName ?? me?.profile.fullName ?? 'Member';
  const username = profile?.username ?? null;
  const avatarUrl = profile?.avatarUrl ?? null;

  const [feed, setFeed] = useState<StatusFeed>(EMPTY_FEED);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [realtimeUnavailable, setRealtimeUnavailable] = useState(false);
  const [visibility, setVisibility] = useState<StatusVisibility | null>(null);
  const [composerMode, setComposerMode] = useState<StatusComposerMode | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null);
  const [viewersStatusId, setViewersStatusId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const refreshTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const refresh = useCallback(async (showLoading = false) => {
    const requestId = ++requestIdRef.current;
    if (showLoading) setLoading(true);
    try {
      const next = await statusService.getStatusFeed();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setFeed(next);
      setError(null);
    } catch (caught) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setError(caught instanceof Error ? caught.message : 'Your status feed could not be loaded.');
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) return;
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      void refresh();
    }, 350);
  }, [refresh]);

  // Try Again checks the session, database structures, functions and storage
  // first, then reloads the feed only when every required part is available.
  const retry = useCallback(async () => {
    setLoading(true);
    try {
      const readiness = await statusService.getStatusReadiness();
      const failed = readiness.checks.find((check) => !check.ok);
      if (failed) {
        if (mountedRef.current) {
          setError(failed.message);
          setLoading(false);
        }
        return;
      }
    } catch (caught) {
      if (mountedRef.current) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'The status service could not be reached. Try again.',
        );
        setLoading(false);
      }
      return;
    }
    await refresh(true);
  }, [refresh]);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      if (mountedRef.current) setNotice(null);
    }, 5000);
  }, []);

  // Load the feed, privacy audience label and initial realtime state.
  useEffect(() => {
    if (!emailVerified) {
      setLoading(false);
      setError('Verify your email address before you use Status.');
      return;
    }
    void refresh(true);
    const controller = new AbortController();
    statusService
      .getStatusPrivacy(controller.signal)
      .then((privacy) => {
        if (!controller.signal.aborted) setVisibility(privacy.visibilityStatus);
      })
      .catch(() => {
        // The welcome panel shows the default audience if this fails.
      });

    // A light polling fallback covers paused or unavailable realtime links.
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 20_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [emailVerified, refresh]);

  // Remove expired items at the exact expiry time as a visual aid. The server
  // already hides expired statuses; the periodic refresh confirms the state.
  useEffect(() => {
    const expiries = [
      ...feed.myStatuses.map((item) => new Date(item.expiresAt).getTime()),
      ...feed.recent.flatMap((group) => group.items.map((item) => new Date(item.expiresAt).getTime())),
    ].filter((value) => Number.isFinite(value) && value > Date.now());
    if (expiries.length === 0) return;
    const delay = Math.min(...expiries) - Date.now() + 1000;
    const timer = window.setTimeout(() => {
      setFeed((current) => pruneExpiredFeed(current));
      void refresh();
    }, Math.max(500, delay));
    return () => window.clearTimeout(timer);
  }, [feed, refresh]);

  // Realtime: one channel per member, scoped by table RLS. Events are debounced
  // into one feed refresh so duplicate events never create duplicate cards.
  useEffect(() => {
    if (!user?.id || !emailVerified) return;
    let disposed = false;
    const channel = supabase
      .channel(`status-feed:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'statuses' },
        () => scheduleRefresh(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'status_reactions' },
        () => scheduleRefresh(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'status_views' },
        () => scheduleRefresh(),
      )
      .subscribe((status) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') {
          setRealtimeUnavailable(false);
          scheduleRefresh();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeUnavailable(true);
        }
      });

    return () => {
      disposed = true;
      void supabase.removeChannel(channel);
    };
  }, [emailVerified, scheduleRefresh, user?.id]);

  const handleViewed = useCallback(
    async (statusId: string) => {
      // Update the indicator at once, then confirm with the server.
      setFeed((current) => markItemViewed(current, statusId));
      try {
        await statusService.recordStatusView(statusId);
        notifyStatusChanged();
      } catch (caught) {
        // If the view was not saved (for example the status just expired),
        // reload so the interface matches the server.
        void refresh();
        throw caught;
      }
    },
    [refresh],
  );

  const handleReactionsUpdated = useCallback(
    (statusId: string, reactions: StatusReactionView[]) => {
      setFeed((current) => setItemReactions(current, statusId, reactions));
    },
    [],
  );

  const handleDelete = useCallback(
    async (statusId: string) => {
      await statusService.deleteStatus(statusId);
      setFeed((current) => {
        const myStatuses = current.myStatuses.filter((item) => item.id !== statusId);
        return { ...current, myStatuses };
      });
      notifyStatusChanged();
      showNotice('Your status was removed.');
      void refresh();
    },
    [refresh, showNotice],
  );

  const handlePublished = useCallback(
    (item: StatusItem) => {
      const publishedAt = new Date().toISOString();
      setComposerMode(null);
      setFeed((current) => {
        const next = {
          ...current,
          myStatuses: [item, ...current.myStatuses.filter((existing) => existing.id !== item.id)],
        };
        // Keep the latest own status at the front for the sidebar preview.
        return { ...next, myStatuses: next.myStatuses.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) };
      });
      notifyStatusChanged();
      showNotice(
        `Status published at ${new Date(publishedAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}. It expires in 24 hours.`,
      );
      void refresh();
    },
    [refresh, showNotice],
  );

  const myGroup = useMemo<StatusGroup | null>(() => {
    if (feed.myStatuses.length === 0) return null;
    return {
      owner: { userId: user?.id ?? 'me', displayName, username, avatarUrl },
      items: [...feed.myStatuses].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      ),
      latestAt: feed.myStatuses[0]?.createdAt ?? new Date().toISOString(),
      hasUnseen: false,
    };
  }, [avatarUrl, displayName, feed.myStatuses, user?.id, username]);

  const viewerGroups = useMemo<StatusGroup[]>(() => {
    if (!viewerTarget) return [];
    if (viewerTarget.kind === 'mine') return myGroup ? [myGroup] : [];
    return feed.recent;
  }, [feed.recent, myGroup, viewerTarget]);

  useEffect(() => {
    if (!viewerTarget) return;
    const exists =
      viewerTarget.kind === 'mine'
        ? feed.myStatuses.some((item) => item.id === viewerTarget.statusId)
        : feed.recent.some((group) => group.owner.userId === viewerTarget.ownerId);
    if (!exists && !loading) setViewerTarget(null);
  }, [feed.myStatuses, feed.recent, loading, viewerTarget]);

  function openMyStatus() {
    const latest = feed.myStatuses[0];
    if (!latest) {
      setComposerMode('text');
      return;
    }
    setViewerTarget({ kind: 'mine', statusId: latest.id });
  }

  function handleSavedPrivacy(privacy: StatusPrivacyView) {
    setVisibility(privacy.visibilityStatus);
    showNotice('Status privacy saved.');
  }

  return (
    <div className="status-app">
      <WorkspaceRail />
      <StatusSidebar
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        myStatuses={feed.myStatuses}
        groups={feed.recent}
        loading={loading}
        error={error}
        onOpenMyStatus={openMyStatus}
        onOpenRecent={(ownerId) => setViewerTarget({ kind: 'recent', ownerId })}
        onCreate={(mode) => setComposerMode(mode)}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onRefresh={() => void retry()}
      />

      <section className="status-main" aria-label="Status workspace">
        {notice ? (
          <div className="st-page-notice">
            <Alert variant="success">{notice}</Alert>
          </div>
        ) : null}
        {realtimeUnavailable ? (
          <div className="st-page-notice">
            <Alert variant="info">
              Live status updates are unavailable. Status refreshes every few seconds.
            </Alert>
          </div>
        ) : null}
        <StatusWelcome
          displayName={displayName}
          myStatuses={feed.myStatuses}
          groups={feed.recent}
          visibility={visibility}
          onCreate={(mode) => setComposerMode(mode)}
          onOpenMyStatus={openMyStatus}
          onOpenPrivacy={() => setPrivacyOpen(true)}
          onOpenRecent={(ownerId) => setViewerTarget({ kind: 'recent', ownerId })}
        />
      </section>

      {composerMode ? (
        <StatusComposer
          key={composerMode}
          initialMode={composerMode}
          displayName={displayName}
          avatarUrl={avatarUrl}
          onClose={() => setComposerMode(null)}
          onPublished={handlePublished}
        />
      ) : null}

      {privacyOpen ? (
        <StatusPrivacyModal
          onClose={() => setPrivacyOpen(false)}
          onSaved={handleSavedPrivacy}
        />
      ) : null}

      {viewerTarget && viewerGroups.length > 0 ? (
        <StatusViewer
          groups={viewerGroups}
          startOwnerId={viewerTarget.kind === 'mine' ? user?.id ?? 'me' : viewerTarget.ownerId}
          startStatusId={viewerTarget.kind === 'mine' ? viewerTarget.statusId : null}
          preferUnseen={viewerTarget.kind === 'recent'}
          suspended={viewersStatusId !== null}
          onClose={() => setViewerTarget(null)}
          onViewed={handleViewed}
          onReactionsUpdated={handleReactionsUpdated}
          onDelete={handleDelete}
          onOpenViewers={(statusId) => setViewersStatusId(statusId)}
          onOpenConversation={(conversationId) => navigate(`/messages/${conversationId}`)}
        />
      ) : null}

      {viewersStatusId ? (
        <StatusViewersPanel
          statusId={viewersStatusId}
          onClose={() => setViewersStatusId(null)}
        />
      ) : null}
    </div>
  );
}
