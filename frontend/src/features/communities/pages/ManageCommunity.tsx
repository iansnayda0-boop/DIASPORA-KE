import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import CommunityMembers from '../components/CommunityMembers';
import CommunitySettings from '../components/CommunitySettings';
import MembershipRequests from '../components/MembershipRequests';
import { useAuth } from '../../../context/AuthContext';
import { getCommunity } from '../services/communityService';
import type { CommunityDetails } from '../types';
import '../../../styles/communities.css';

export default function ManageCommunity() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [community, setCommunity] = useState<CommunityDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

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
    void load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey]);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  if (loading) return <LoadingScreen message="Loading the organiser dashboard…" />;

  if (error || !community) {
    return (
      <section className="card empty-state-card">
        <h1>Community not available</h1>
        <p>{error ?? 'This community could not be loaded.'}</p>
        <Link to="/communities/me" className="btn btn-primary">
          Back to my communities
        </Link>
      </section>
    );
  }

  if (!community.viewer.canManage) {
    return (
      <section className="card empty-state-card">
        <h1>You do not manage this community</h1>
        <p>Only the owner and organisers can open this dashboard.</p>
        <Link to={`/communities/${community.id}`} className="btn btn-primary">
          Back to the community
        </Link>
      </section>
    );
  }

  return (
    <>
      <Link to={`/communities/${community.id}`} className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to {community.name}
      </Link>

      <div className="page-heading">
        <div>
          <h1>Manage {community.name}</h1>
          <p>Review requests, manage members and update the community.</p>
        </div>
        <span className="tag">
          Your role: {community.viewer.role === 'OWNER' ? 'Owner' : 'Organiser'}
        </span>
      </div>

      <section className="dashboard-grid" aria-label="Community overview">
        <div className="card stat-card">
          <h2>Approved members</h2>
          <p>{community.counts?.approved ?? community.memberCount}</p>
          <small>Counted from approved memberships</small>
        </div>
        <div className="card stat-card">
          <h2>Pending requests</h2>
          <p>{community.counts?.pending ?? 0}</p>
          <small>Waiting for a decision</small>
        </div>
        <div className="card stat-card">
          <h2>Joining policy</h2>
          <p style={{ fontSize: '1.15rem' }}>
            {community.joinPolicy === 'OPEN' ? 'Open to join' : 'Approval needed'}
          </p>
          <small>{community.visibility === 'PUBLIC' ? 'Public community' : 'Private community'}</small>
        </div>
      </section>

      <div className="manage-stack">
        <MembershipRequests communityId={community.id} onChanged={refresh} />

        {user ? (
          <CommunityMembers
            communityId={community.id}
            viewerRole={community.viewer.role}
            viewerUserId={user.id}
            onChanged={refresh}
          />
        ) : null}

        <section aria-labelledby="settings-heading">
          <h2 id="settings-heading" className="section-heading">
            Community settings
          </h2>
          <CommunitySettings community={community} onSaved={() => refresh()} />
        </section>
      </div>

      <Alert variant="info">
        <p>
          An owner cannot leave or be removed. Transfer ownership first. Removed members can request
          to join again.
        </p>
      </Alert>
    </>
  );
}
