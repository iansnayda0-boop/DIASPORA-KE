import { useCallback, useEffect, useState } from 'react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatDate } from '../../../utils/formatDate';
import { listRequests, reviewRequest } from '../services/communityService';
import type { CommunityMemberView } from '../types';
import '../../../styles/communities.css';

interface Props {
  communityId: string;
  onChanged: () => void;
}

/** The pending-request queue for owners and organisers. */
export default function MembershipRequests({ communityId, onChanged }: Props) {
  const [items, setItems] = useState<CommunityMemberView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      return listRequests(communityId, { page: 1 }, signal)
        .then((page) => {
          setItems(page.items);
          setError(null);
        })
        .catch((caught: unknown) => {
          if (signal?.aborted) return;
          setError(caught instanceof Error ? caught.message : 'Requests could not be loaded.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [communityId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function decide(member: CommunityMemberView, decision: 'APPROVED' | 'REJECTED') {
    setBusyId(member.membershipId);
    setError(null);
    setNotice(null);
    try {
      await reviewRequest(communityId, member.membershipId, decision);
      setItems((current) => current.filter((item) => item.membershipId !== member.membershipId));
      setNotice(
        decision === 'APPROVED'
          ? `${member.displayName} is now a member.`
          : `The request from ${member.displayName} was rejected.`,
      );
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The request could not be reviewed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="card community-panel" aria-labelledby="requests-heading">
      <div className="panel-head">
        <h2 id="requests-heading">Join requests</h2>
        <span className="tag">{items.length} pending</span>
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

      {loading ? <p className="field-hint">Loading requests…</p> : null}

      {!loading && items.length === 0 ? (
        <p className="field-hint">There are no pending requests.</p>
      ) : null}

      {items.length > 0 ? (
        <ul className="member-list">
          {items.map((member) => (
            <li key={member.membershipId} className="member-row">
              <ProfileAvatar url={member.avatarUrl} name={member.displayName} size="sm" />
              <div className="member-identity">
                <span className="member-name">{member.displayName}</span>
                <span className="member-meta">
                  Requested {formatDate(member.requestedAt)}
                  {member.country ? ` · ${member.country}` : ''}
                </span>
              </div>
              <div className="member-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={() => void decide(member, 'APPROVED')}
                  disabled={busyId === member.membershipId}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => void decide(member, 'REJECTED')}
                  disabled={busyId === member.membershipId}
                >
                  Reject
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
