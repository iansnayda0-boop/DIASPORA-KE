import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatDate } from '../../../utils/formatDate';
import {
  listMembers,
  removeMember,
  setMemberRole,
  transferOwnership,
} from '../services/communityService';
import type { CommunityMemberView, MembershipRole } from '../types';
import '../../../styles/communities.css';

interface Props {
  communityId: string;
  viewerRole: MembershipRole | null;
  viewerUserId: string;
  onChanged: () => void;
}

const ROLE_LABEL: Record<MembershipRole, string> = {
  OWNER: 'Owner',
  ORGANISER: 'Organiser',
  COMMUNITY_ADMIN: 'Community admin',
  MODERATOR: 'Moderator',
  MEMBER: 'Member',
};

/** Approved members with the actions the current viewer is allowed to use. */
export default function CommunityMembers({
  communityId,
  viewerRole,
  viewerUserId,
  onChanged,
}: Props) {
  const [items, setItems] = useState<CommunityMemberView[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');

  const load = useCallback(
    async (nextPage: number, search: string, append: boolean, signal?: AbortSignal) => {
      setLoading(true);
      try {
        const result = await listMembers(
          communityId,
          { status: 'APPROVED', q: search || undefined, page: nextPage },
          signal,
        );
        if (signal?.aborted) return;
        setItems((current) => (append ? [...current, ...result.items] : result.items));
        setHasMore(result.hasMore);
        setPage(result.page);
        setError(null);
      } catch (caught) {
        if (signal?.aborted) return;
        setError(caught instanceof Error ? caught.message : 'The member list could not be loaded.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [communityId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(1, query, false, controller.signal);
    return () => controller.abort();
  }, [load, query]);

  async function runAction(
    member: CommunityMemberView,
    action: 'promote' | 'demote' | 'remove' | 'transfer',
  ) {
    if (action === 'remove' && !window.confirm(`Remove ${member.displayName} from this community?`)) {
      return;
    }
    if (
      action === 'transfer' &&
      !window.confirm(
        `Make ${member.displayName} the owner? You will become an organiser. This cannot be undone by you.`,
      )
    ) {
      return;
    }

    setBusyId(member.membershipId);
    setError(null);
    setNotice(null);

    try {
      if (action === 'promote') {
        await setMemberRole(communityId, member.membershipId, 'ORGANISER');
        setNotice(`${member.displayName} is now an organiser.`);
      } else if (action === 'demote') {
        await setMemberRole(communityId, member.membershipId, 'MEMBER');
        setNotice(`${member.displayName} is now an ordinary member.`);
      } else if (action === 'remove') {
        await removeMember(communityId, member.membershipId);
        setItems((current) => current.filter((item) => item.membershipId !== member.membershipId));
        setNotice(`${member.displayName} was removed.`);
      } else {
        await transferOwnership(communityId, member.userId);
        setNotice(`${member.displayName} is now the owner.`);
      }
      onChanged();
      if (action !== 'remove') await load(1, query, false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action could not be completed.');
    } finally {
      setBusyId(null);
    }
  }

  function canRemove(member: CommunityMemberView): boolean {
    if (member.userId === viewerUserId) return false;
    if (member.role === 'OWNER') return false;
    if (viewerRole === 'OWNER') return true;
    if (viewerRole === 'ORGANISER') return member.role === 'MEMBER';
    return false;
  }

  return (
    <section className="card community-panel" aria-labelledby="members-heading">
      <div className="panel-head">
        <h2 id="members-heading">Members</h2>
      </div>

      <form
        className="member-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(term.trim());
        }}
      >
        <label className="visually-hidden" htmlFor="member-search-input">
          Search members by name or username
        </label>
        <input
          id="member-search-input"
          className="input"
          type="search"
          placeholder="Search members"
          value={term}
          maxLength={80}
          onChange={(event) => setTerm(event.target.value)}
        />
        <button type="submit" className="btn btn-secondary">
          <Search size={15} aria-hidden="true" />
          Search
        </button>
      </form>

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

      {loading && items.length === 0 ? <p className="field-hint">Loading members…</p> : null}

      {!loading && items.length === 0 ? (
        <p className="field-hint">
          {query ? 'No member matches that search.' : 'This community has no approved members yet.'}
        </p>
      ) : null}

      {items.length > 0 ? (
        <ul className="member-list">
          {items.map((member) => {
            const isSelf = member.userId === viewerUserId;
            const busy = busyId === member.membershipId;
            return (
              <li key={member.membershipId} className="member-row">
                <ProfileAvatar url={member.avatarUrl} name={member.displayName} size="sm" />
                <div className="member-identity">
                  <span className="member-name">
                    {member.displayName}
                    {isSelf ? ' (you)' : ''}
                  </span>
                  <span className="member-meta">
                    {ROLE_LABEL[member.role]}
                    {member.joinedAt ? ` · Joined ${formatDate(member.joinedAt)}` : ''}
                    {member.city || member.country
                      ? ` · ${[member.city, member.country].filter(Boolean).join(', ')}`
                      : ''}
                  </span>
                </div>

                <div className="member-actions">
                  {viewerRole === 'OWNER' && member.role === 'MEMBER' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => void runAction(member, 'promote')}
                      disabled={busy}
                    >
                      Make organiser
                    </button>
                  ) : null}
                  {viewerRole === 'OWNER' && member.role === 'ORGANISER' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => void runAction(member, 'demote')}
                      disabled={busy}
                    >
                      Make member
                    </button>
                  ) : null}
                  {viewerRole === 'OWNER' && !isSelf && member.role !== 'OWNER' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => void runAction(member, 'transfer')}
                      disabled={busy}
                    >
                      Make owner
                    </button>
                  ) : null}
                  {canRemove(member) ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small btn-danger-outline"
                      onClick={() => void runAction(member, 'remove')}
                      disabled={busy}
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {hasMore ? (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void load(page + 1, query, true)}
          disabled={loading}
        >
          {loading ? 'Loading…' : 'Load more members'}
        </button>
      ) : null}
    </section>
  );
}
