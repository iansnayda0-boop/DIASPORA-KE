import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, LogOut, Pencil, Settings2, UserPlus, XCircle } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import CommunityHeader from '../components/CommunityHeader';
import CommunityMembers from '../components/CommunityMembers';
import { useAuth } from '../../../context/AuthContext';
import {
  cancelRequest,
  getCommunity,
  joinCommunity,
  leaveCommunity,
} from '../services/communityService';
import type { CommunityDetails as Details } from '../types';
import '../../../styles/communities.css';

export default function CommunityDetails() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [community, setCommunity] = useState<Details | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const result = await getCommunity(id, signal);
        if (signal?.aborted) return;
        setCommunity(result);
        setError(null);
      } catch (caught) {
        if (signal?.aborted) return;
        setError(caught instanceof Error ? caught.message : 'This community could not be loaded.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function runAction(action: 'join' | 'cancel' | 'leave') {
    if (
      action === 'leave' &&
      !window.confirm('Leave this community? You will lose access to its member area.')
    ) {
      return;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const updated =
        action === 'join'
          ? await joinCommunity(id)
          : action === 'cancel'
            ? await cancelRequest(id)
            : await leaveCommunity(id);
      setCommunity(updated);
      setNotice(
        action === 'join'
          ? updated.viewer.status === 'PENDING'
            ? 'Your request was sent. An organiser will review it.'
            : 'You joined the community.'
          : action === 'cancel'
            ? 'Your request was cancelled.'
            : 'You left the community.',
      );
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'The action could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingScreen message="Loading this community…" />;

  if (error || !community) {
    return (
      <section className="card empty-state-card">
        <h1>Community not available</h1>
        <p>{error ?? 'This community does not exist, or you are not allowed to see it.'}</p>
        <div className="form-actions">
          <Link to="/communities" className="btn btn-primary">
            Back to communities
          </Link>
        </div>
      </section>
    );
  }

  const { viewer } = community;
  const canManage = viewer.canManage;

  return (
    <>
      <Link to="/communities" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to communities
      </Link>

      {actionError ? (
        <Alert variant="error">
          <p>{actionError}</p>
        </Alert>
      ) : null}
      {notice ? (
        <Alert variant="success">
          <p>{notice}</p>
        </Alert>
      ) : null}

      <CommunityHeader
        community={community}
        actions={
          <>
            {canManage ? (
              <>
                <Link to={`/communities/${community.id}/manage`} className="btn btn-primary">
                  <Settings2 size={16} aria-hidden="true" />
                  Manage community
                </Link>
                <Link to={`/communities/${community.id}/edit`} className="btn btn-secondary">
                  <Pencil size={16} aria-hidden="true" />
                  Edit details
                </Link>
              </>
            ) : null}

            {viewer.status === 'PENDING' ? (
              <>
                <span className="status-pill">Request pending</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void runAction('cancel')}
                  disabled={busy}
                >
                  <XCircle size={16} aria-hidden="true" />
                  Cancel request
                </button>
              </>
            ) : null}

            {viewer.isMember && !viewer.isOwner ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void runAction('leave')}
                disabled={busy}
              >
                <LogOut size={16} aria-hidden="true" />
                Leave community
              </button>
            ) : null}

            {viewer.isMember && viewer.isOwner ? (
              <span className="status-pill">You own this community</span>
            ) : null}

            {!viewer.isMember && viewer.status !== 'PENDING' ? (
              <>
                {viewer.status === 'REJECTED' || viewer.status === 'REMOVED' || viewer.status === 'LEFT' ? (
                  <span className="status-pill status-pill-muted">
                    Your last membership ended ({viewer.status.toLowerCase()})
                  </span>
                ) : null}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void runAction('join')}
                  disabled={busy}
                >
                  <UserPlus size={16} aria-hidden="true" />
                  {community.joinPolicy === 'OPEN' ? 'Join community' : 'Request to join'}
                </button>
              </>
            ) : null}
          </>
        }
      />

      <div className="community-details-grid">
        <div className="community-main">
          <section className="card community-panel" aria-labelledby="about-heading">
            <h2 id="about-heading">About this community</h2>
            <p className="community-about">{community.description}</p>
            <dl className="community-facts">
              <div>
                <dt>Country</dt>
                <dd>{community.country}</dd>
              </div>
              <div>
                <dt>City</dt>
                <dd>{community.city}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{community.category.name}</dd>
              </div>
              <div>
                <dt>Visibility</dt>
                <dd>{community.visibility === 'PUBLIC' ? 'Public' : 'Private'}</dd>
              </div>
              <div>
                <dt>Membership</dt>
                <dd>{community.joinPolicy === 'OPEN' ? 'Open to join' : 'Approval needed'}</dd>
              </div>
              <div>
                <dt>Members</dt>
                <dd>{community.memberCount}</dd>
              </div>
            </dl>
          </section>

          {community.memberListVisible && user ? (
            <CommunityMembers
              communityId={community.id}
              viewerRole={viewer.role}
              viewerUserId={user.id}
              onChanged={() => void load()}
            />
          ) : (
            <section className="card community-panel">
              <h2>Members</h2>
              <p className="field-hint">
                The member list of a private community is visible to its members only.
              </p>
            </section>
          )}
        </div>

        <aside className="community-side">
          <section className="card community-panel" aria-labelledby="organisers-heading">
            <h2 id="organisers-heading">Organisers</h2>
            {community.organisers.length === 0 ? (
              <p className="field-hint">
                {community.memberListVisible
                  ? 'No organisers yet.'
                  : 'Organisers are hidden for this private community.'}
              </p>
            ) : (
              <ul className="organiser-list">
                {community.organisers.map((organiser) => (
                  <li key={organiser.membershipId}>
                    <ProfileAvatar url={organiser.avatarUrl} name={organiser.displayName} size="sm" />
                    <div>
                      <Link to={`/people/${organiser.userId}`} className="organiser-name">
                        {organiser.displayName}
                      </Link>
                      <span className="member-meta">
                        {organiser.role === 'OWNER' ? 'Owner' : 'Organiser'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {viewer.canManage && community.counts ? (
            <section className="card community-panel" aria-labelledby="stats-heading">
              <h2 id="stats-heading">Your community</h2>
              <dl className="community-facts single">
                <div>
                  <dt>Approved members</dt>
                  <dd>{community.counts.approved}</dd>
                </div>
                <div>
                  <dt>Pending requests</dt>
                  <dd>{community.counts.pending}</dd>
                </div>
                <div>
                  <dt>Your role</dt>
                  <dd>{viewer.role === 'OWNER' ? 'Owner' : 'Organiser'}</dd>
                </div>
              </dl>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
