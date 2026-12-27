import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import CommunitySettings from '../components/CommunitySettings';
import { getCommunity } from '../services/communityService';
import type { CommunitySummary } from '../types';
import '../../../styles/communities.css';

export default function EditCommunity() {
  const { id = '' } = useParams<{ id: string }>();
  const [community, setCommunity] = useState<CommunitySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
  }, [load]);

  if (loading) return <LoadingScreen message="Loading community settings…" />;

  if (error || !community) {
    return (
      <section className="card empty-state-card">
        <h1>Community not available</h1>
        <p>{error ?? 'This community could not be loaded.'}</p>
        <Link to="/communities" className="btn btn-primary">
          Back to communities
        </Link>
      </section>
    );
  }

  if (!community.viewer.canManage) {
    return (
      <section className="card empty-state-card">
        <h1>Only organisers can edit this community</h1>
        <p>Ask an owner or an organiser if you need a change.</p>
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
          <h1>Edit community</h1>
          <p>Update the details, the joining rules and the images.</p>
        </div>
      </div>

      <Alert variant="info">
        <p>
          Changing visibility affects who can find this community. A private community is not listed
          in the Communities page.
        </p>
      </Alert>

      <div style={{ marginTop: '1rem' }}>
        <CommunitySettings community={community} onSaved={setCommunity} />
      </div>
    </>
  );
}
