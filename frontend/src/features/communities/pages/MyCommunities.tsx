import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import CommunityCard from '../components/CommunityCard';
import {
  cancelRequest,
  leaveCommunity,
  listMyCommunities,
} from '../services/communityService';
import type { MyCommunitiesView, MyCommunityGroup } from '../types';
import { formatDate } from '../../../utils/formatDate';
import '../../../styles/communities.css';

type Tab = 'memberships' | 'pending' | 'managing' | 'other';

const TAB_LABELS: Record<Tab, string> = {
  memberships: 'My memberships',
  pending: 'Pending requests',
  managing: 'Communities I manage',
  other: 'Past memberships',
};

export default function MyCommunities() {
  const [view, setView] = useState<MyCommunitiesView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('memberships');

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await listMyCommunities(signal);
      if (signal?.aborted) return;
      setView(result);
      setError(null);
    } catch (caught) {
      if (signal?.aborted) return;
      setError(caught instanceof Error ? caught.message : 'Your communities could not be loaded.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleLeave(group: MyCommunityGroup) {
    if (!window.confirm(`Leave ${group.community.name}?`)) return;
    setBusyId(group.membershipId);
    setError(null);
    setNotice(null);
    try {
      await leaveCommunity(group.community.id);
      setNotice(`You left ${group.community.name}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'You could not leave this community.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(group: MyCommunityGroup) {
    setBusyId(group.membershipId);
    setError(null);
    setNotice(null);
    try {
      await cancelRequest(group.community.id);
      setNotice(`Your request to ${group.community.name} was cancelled.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The request could not be cancelled.');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <LoadingScreen message="Loading your communities…" />;

  if (error && !view) {
    return (
      <section className="card empty-state-card">
        <h1>Your communities could not be loaded</h1>
        <p>{error}</p>
        <button type="button" className="btn btn-primary" onClick={() => void load()}>
          Try again
        </button>
      </section>
    );
  }

  const groups = view?.[tab] ?? [];
  const counts = {
    memberships: view?.memberships.length ?? 0,
    pending: view?.pending.length ?? 0,
    managing: view?.managing.length ?? 0,
    other: view?.other.length ?? 0,
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>My communities</h1>
          <p>Your memberships, your requests and the communities you manage.</p>
        </div>
        <div className="form-actions">
          <Link to="/communities" className="btn btn-secondary">
            Discover communities
          </Link>
          <Link to="/communities/new" className="btn btn-primary">
            <Plus size={16} aria-hidden="true" />
            Create community
          </Link>
        </div>
      </div>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}
      {notice ? (
        <Alert variant="success">
          <p>{notice}</p>
        </Alert>
      ) : null}

      <div className="tabs" role="tablist" aria-label="Community groups">
        {(Object.keys(TAB_LABELS) as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`tab${tab === key ? ' is-active' : ''}`}
            onClick={() => setTab(key)}
          >
            {TAB_LABELS[key]} ({counts[key]})
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <div className="empty-state-card card">
          <h2>Nothing here yet</h2>
          <p>
            {tab === 'memberships'
              ? 'Join a community and it will appear here.'
              : tab === 'pending'
                ? 'You have no pending requests.'
                : tab === 'managing'
                  ? 'You do not manage a community yet. Create one to start.'
                  : 'No past memberships.'}
          </p>
          <Link to="/communities" className="btn btn-secondary">
            Browse communities
          </Link>
        </div>
      ) : (
        <ul className="community-grid">
          {groups.map((group) => (
            <li key={group.membershipId}>
              <CommunityCard community={group.community} />
              <div className="my-community-actions">
                <span className="member-meta">
                  {group.role === 'OWNER'
                    ? 'Owner'
                    : group.role === 'ORGANISER'
                      ? 'Organiser'
                      : 'Member'}
                  {group.joinedAt ? ` · joined ${formatDate(group.joinedAt)}` : ''}
                  {group.status === 'PENDING' ? ` · requested ${formatDate(group.requestedAt)}` : ''}
                </span>
                <div className="form-actions">
                  {group.role === 'OWNER' || group.role === 'ORGANISER' ? (
                    <Link
                      to={`/communities/${group.community.id}/manage`}
                      className="btn btn-secondary btn-small"
                    >
                      Manage
                    </Link>
                  ) : null}
                  {group.status === 'PENDING' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => void handleCancel(group)}
                      disabled={busyId === group.membershipId}
                    >
                      Cancel request
                    </button>
                  ) : null}
                  {group.status === 'APPROVED' && group.role !== 'OWNER' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => void handleLeave(group)}
                      disabled={busyId === group.membershipId}
                    >
                      Leave
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
